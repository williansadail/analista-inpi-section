import { createHash, randomUUID } from 'node:crypto';

import type { CandidateEnrichmentClient } from '../candidate-enrichment/candidate-enrichment.types.js';
import { buildTrademarkAnalysisEvidenceBundle } from '../evidence/build-trademark-analysis-evidence.js';
import type { TrademarkProcessDetail } from '../inpi/types/trademark-process.types.js';
import type { TrademarkSearchQuery, TrademarkSearchResponse, TrademarkSearchResult } from '../inpi/types/trademark-search.types.js';
import { analyzeTrademark } from '../trademark-analysis/analyze-trademark.js';

export class SkillIntegrationError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'SkillIntegrationError';
  }
}

export interface SkillCollectionInput {
  mark: string;
  businessDescription?: string;
  enrichmentLimit?: number;
}

export interface SkillCollectionDependencies {
  createClient: () => CandidateEnrichmentClient;
  source: 'live-inpi' | 'offline-fixture';
  engine: { packageVersion: string; sourceSnapshotSha256: string };
  now?: () => string;
}

const resultSnapshot = (result: TrademarkSearchResult): TrademarkSearchResult => ({
  processNumber: result.processNumber,
  priority: result.priority,
  mark: result.mark,
  status: result.status,
  holder: result.holder,
  class: result.class,
});

const searchSnapshot = (response: TrademarkSearchResponse): TrademarkSearchResponse => ({
  query: { mark: response.query.mark, mode: response.query.mode },
  totalResults: response.totalResults,
  totalPages: response.totalPages,
  results: response.results.map(resultSnapshot),
});

// Allowlist the parser's public fields; never serialize client/session objects.
const detailSnapshot = (detail: TrademarkProcessDetail): TrademarkProcessDetail => ({
  processNumber: detail.processNumber,
  mark: detail.mark,
  status: detail.status,
  presentation: detail.presentation,
  nature: detail.nature,
  holder: detail.holder,
  filingDate: detail.filingDate,
  ...(detail.concessionDate !== undefined ? { concessionDate: detail.concessionDate } : {}),
  ...(detail.validityDate !== undefined ? { validityDate: detail.validityDate } : {}),
  ...(detail.representative !== undefined ? { representative: detail.representative } : {}),
  classes: detail.classes.map((item) => ({
    code: item.code, system: item.system,
    ...(item.edition !== undefined ? { edition: item.edition } : {}),
    ...(item.status !== undefined ? { status: item.status } : {}),
    specifications: [...item.specifications],
  })),
  publications: detail.publications.map((item) => ({
    rpi: item.rpi, date: item.date, complement: item.complement,
    ...(item.dispatchCode !== undefined ? { dispatchCode: item.dispatchCode } : {}),
    ...(item.dispatchDescription !== undefined ? { dispatchDescription: item.dispatchDescription } : {}),
  })),
  petitions: detail.petitions.map((item) => ({
    protocolNumber: item.protocolNumber, date: item.date,
    service: item.service, client: item.client,
  })),
});

export const snapshotSha256 = (snapshot: unknown) =>
  createHash('sha256').update(JSON.stringify(snapshot), 'utf8').digest('hex');

interface SearchCapture {
  id: string;
  clientId: string;
  purpose: 'plan' | 'relocation';
  startedAt: string;
  completedAt: string;
  snapshot: TrademarkSearchResponse;
  sha256: string;
}

interface DetailCapture {
  id: string;
  searchId: string;
  clientId: string;
  startedAt: string;
  completedAt: string;
  snapshot: TrademarkProcessDetail;
  sha256: string;
}

const fail = (code: string, message: string): never => {
  throw new SkillIntegrationError(code, message);
};

export const normalizeSkillCollectionInput = (input: SkillCollectionInput) => {
  if (!input || typeof input.mark !== 'string' || !input.mark.trim()) {
    return fail('INVALID_MARK', 'Informe a marca como texto não vazio.');
  }
  if (input.businessDescription !== undefined && typeof input.businessDescription !== 'string') {
    return fail('INVALID_BUSINESS_DESCRIPTION', 'A descrição deve ser textual.');
  }
  const enrichmentLimit = input.enrichmentLimit ?? 1;
  if (!Number.isInteger(enrichmentLimit) || enrichmentLimit < 1 || enrichmentLimit > 3) {
    return fail('INVALID_LIMIT', 'O limite de detalhes deve estar entre 1 e 3.');
  }
  return {
    mark: input.mark.trim(), enrichmentLimit,
    ...(input.businessDescription?.trim() ? { businessDescription: input.businessDescription.trim() } : {}),
  };
};

export const collectSkillDossier = async (
  input: SkillCollectionInput,
  dependencies: SkillCollectionDependencies,
) => {
  const subject = normalizeSkillCollectionInput(input);
  if (!['live-inpi', 'offline-fixture'].includes(dependencies.source)) {
    return fail('INVALID_SOURCE', 'Identifique coleta real ou reprodução offline.');
  }
  const runId = randomUUID();
  const now = dependencies.now ?? (() => new Date().toISOString());
  const startedAt = now();
  const searches: SearchCapture[] = [];
  const details: DetailCapture[] = [];
  const clients = new Set<CandidateEnrichmentClient>();
  const wrapClient = (purpose: SearchCapture['purpose']): CandidateEnrichmentClient => {
    const client = dependencies.createClient();
    if (clients.has(client)) return fail('CLIENT_REUSED', 'Cada sessão exige uma instância independente.');
    clients.add(client);
    const clientId = `${runId}:client:${clients.size}`;
    let activeSearchId: string | undefined;
    const bindings = new WeakMap<TrademarkSearchResult, { searchId: string; snapshot: TrademarkSearchResult }>();
    return {
      async searchTrademark(query: TrademarkSearchQuery) {
        activeSearchId = undefined;
        const searchStartedAt = now();
        const response = await client.searchTrademark(query);
        if (response.query.mark !== query.mark || response.query.mode !== query.mode ||
            !Number.isInteger(response.totalResults) || response.totalResults < 0 ||
            response.results.length !== response.totalResults ||
            !Number.isInteger(response.totalPages) || response.totalPages < 0 ||
            (response.totalResults > 0 && response.totalPages < 1) ||
            new Set(response.results.map((item) => item.processNumber)).size !== response.results.length ||
            response.results.some((item) => !/^\d{9}$/u.test(item.processNumber))) {
          return fail('INCONSISTENT_SEARCH', 'A resposta não corresponde à consulta ou à paginação completa.');
        }
        const snapshot = searchSnapshot(response);
        const id = `${runId}:search:${searches.length + 1}`;
        searches.push({ id, clientId, purpose, startedAt: searchStartedAt,
          completedAt: now(), snapshot, sha256: snapshotSha256(snapshot) });
        activeSearchId = id;
        for (const result of response.results) {
          bindings.set(result, { searchId: id, snapshot: resultSnapshot(result) });
        }
        return response; // Preserve original objects for the session-bound detail API.
      },
      async getTrademarkProcess(result: TrademarkSearchResult) {
        const binding = bindings.get(result);
        if (!binding || binding.searchId !== activeSearchId ||
            snapshotSha256(binding.snapshot) !== snapshotSha256(resultSnapshot(result))) {
          return fail('UNBOUND_RESULT', 'O detalhe exige o objeto íntegro da pesquisa ativa desta sessão.');
        }
        const detailStartedAt = now();
        const detail = await client.getTrademarkProcess(result);
        if (detail.processNumber !== binding.snapshot.processNumber) {
          return fail('DETAIL_MISMATCH', 'O número oficial do detalhe diverge do resultado solicitado.');
        }
        const snapshot = detailSnapshot(detail);
        details.push({ id: `${runId}:detail:${details.length + 1}`,
          clientId, searchId: binding.searchId, startedAt: detailStartedAt,
          completedAt: now(), snapshot, sha256: snapshotSha256(snapshot) });
        return snapshot;
      },
    };
  };
  const analysis = await analyzeTrademark(subject, {
    createSearchClient: () => wrapClient('plan'),
    createEnrichmentClient: () => wrapClient('relocation'),
  });
  const completedAt = now();
  const evidence = buildTrademarkAnalysisEvidenceBundle(analysis, { collectedAt: completedAt });
  const links = analysis.execution.uniqueResults.map((result) => {
    const detail = details.find((item) => item.snapshot.processNumber === result.processNumber);
    const detailSearch = searches.find((item) => item.id === detail?.searchId);
    const relocated = detailSearch?.snapshot.results.find((item) => item.processNumber === result.processNumber);
    if (relocated && snapshotSha256(resultSnapshot(result)) !== snapshotSha256(relocated)) {
      return fail('RESULT_CHANGED', `Os dados de ${result.processNumber} mudaram na relocalização; atualize a coleta.`);
    }
    return {
      processNumber: result.processNumber,
      searchIds: searches.filter((item) => item.purpose === 'plan' &&
        item.snapshot.results.some((entry) => entry.processNumber === result.processNumber)).map((item) => item.id),
      ...(detail ? { detailId: detail.id, detailSearchId: detail.searchId } : {}),
    };
  });
  return {
    schemaVersion: '1.0' as const,
    skill: 'analisar-registrar-marcas-inpi' as const,
    run: { id: runId, source: dependencies.source, startedAt, completedAt,
      engine: { ...dependencies.engine }, evidenceKind: 'parsed-public-data' as const,
      rawHtmlCaptured: false as const },
    subject,
    evidence,
    collection: { searches, details, links },
    coverage: {
      searchModes: ['exact', 'radical'],
      classFilter: null,
      pagination: 'validated-by-engine',
      detailedProcesses: details.length,
      undetailedProcesses: evidence.statistics.undetailedProcesses,
      preventiveStages: [
        ['01', 'Negócio', 'pending'], ['02', 'Titularidade', 'pending'],
        ['03', 'Direitos de criação', 'pending'], ['04', 'Apresentação', 'pending'],
        ['05', 'Classes e especificações', 'pending'], ['06', 'Registrabilidade', 'pending'],
        ['07', 'Busca de anterioridades', 'partial'], ['08', 'Investigação dos processos', details.length ? 'partial' : 'pending'],
        ['09', 'Comparação e afinidade', 'pending'], ['10', 'Direitos e pesquisa externa', 'pending'],
        ['11', 'Parecer e mitigação', 'pending'], ['12', 'Internacional', 'pending'],
        ['13', 'Revisão e depósito', 'pending'], ['14', 'Acompanhamento e manutenção', 'pending'],
      ].map(([id, stage, status]) => ({ id, stage, status })),
    },
    review: {
      status: 'pending-skill-review',
      recommendation: null,
      risks: [],
      comparisons: [],
      pending: [
        'Validar negócio, titular, sinal definitivo, classes e especificações.',
        'Executar variantes fonéticas, traduções e busca figurativa/Viena pertinentes.',
        'Avaliar classes afins e investigar uso anterior e fontes externas.',
        'Revisar todos os processos relevantes; o limite de detalhes usa ranking nominativo.',
        'Consultar peças decisivas, prioridades e imagens não cobertas pelo contrato do motor.',
        'Aplicar o roteiro preventivo e fundamentar a conclusão por sinal/classe/especificação.',
      ],
    },
    limitations: [
      ...(dependencies.source === 'offline-fixture' ? ['REPRODUÇÃO OFFLINE: dados históricos de fixtures; não é consulta atual ao INPI.'] : []),
      'A coleta não constitui parecer de viabilidade nem mede probabilidade de deferimento.',
      'Pesquisa sem filtro de classe não substitui análise de cobertura e afinidade mercadológica.',
      'Somente os candidatos selecionados tiveram detalhes abertos; ranking não decide risco jurídico.',
      'Snapshots e hashes representam dados públicos interpretados pelo parser, não HTML bruto ou autenticidade oficial.',
      'O instante collectedAt do bundle é o encerramento da coleta; os horários por operação estão em collection.',
      'Não há conclusão automática favorável, mesmo quando a busca retorna zero resultados.',
    ],
  };
};

export type TrademarkSkillDossier = Awaited<ReturnType<typeof collectSkillDossier>>;
