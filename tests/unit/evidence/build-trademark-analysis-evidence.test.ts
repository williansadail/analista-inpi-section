import { describe, expect, it, vi } from 'vitest';

import {
  buildTrademarkAnalysisEvidenceBundle,
  serializeTrademarkAnalysisEvidenceBundle,
  TrademarkEvidenceError,
  type ExecutedTrademarkResult,
  type TrademarkAnalysis,
  type TrademarkProcessDetail,
  type TrademarkSearchPlanQuery,
} from '../../../src/index.js';

const collectedAt = '2026-08-16T12:00:00.000Z';

const exactQuery: TrademarkSearchPlanQuery = {
  term: 'CAF\u00c9 ALPHA',
  mode: 'exact',
  reason: 'full-mark-exact',
};
const radicalQuery: TrademarkSearchPlanQuery = {
  term: 'CAF\u00c9 ALPHA',
  mode: 'radical',
  reason: 'full-mark-radical',
};

const result = (
  processNumber: string,
  mark: string,
  origins: ExecutedTrademarkResult['origins'],
  priority = '',
): ExecutedTrademarkResult => ({
  processNumber,
  priority,
  mark,
  status: 'Pedido em analise',
  holder: `TITULAR ${processNumber}`,
  class: 'NCL(12) 41',
  origins,
});

const detail = (processNumber = '900000001'): TrademarkProcessDetail => ({
  processNumber,
  mark: 'CAF\u00c9 ALPHA',
  status: 'Registro em vigor',
  presentation: 'Nominativa',
  nature: 'Produto e/ou servico',
  holder: 'TITULAR 900000001',
  filingDate: '01/02/2020',
  concessionDate: '03/04/2023',
  validityDate: '03/04/2033',
  representative: 'REPRESENTANTE PUBLICO',
  classes: [
    {
      code: '41',
      system: 'nice',
      edition: '12',
      status: 'Ativa',
      specifications: ['Educacao', 'Treinamento'],
    },
    {
      code: '38',
      system: 'nice',
      specifications: ['Telecomunicacoes'],
    },
  ],
  publications: [
    {
      rpi: '2800',
      date: '10/05/2023',
      complement: 'Concessao observada',
      dispatchCode: '351',
      dispatchDescription: 'Deferimento',
    },
    {
      rpi: '2801',
      date: '17/05/2023',
      complement: '',
      dispatchDescription: 'Publicacao sem codigo',
    },
  ],
  petitions: [
    {
      protocolNumber: '850240000001',
      date: '20/05/2023',
      service: 'Cumprimento de exigencia',
      client: 'PARTE PUBLICA DA PETICAO',
    },
  ],
});

const buildAnalysis = (): TrademarkAnalysis => {
  const first = result(
    '900000001',
    'CAF\u00c9 ALPHA',
    [exactQuery, radicalQuery],
    '01/01/2020',
  );
  const second = result('900000002', 'ALPHA CAF\u00c9', [radicalQuery]);
  const third = result('900000003', 'CAFETERIA ALPHA', [radicalQuery]);
  const plan = {
    originalMark: 'Caf\u00e9 Alpha',
    normalizedMark: 'CAF\u00c9 ALPHA',
    queries: [exactQuery, radicalQuery],
  };
  const metrics = {
    exactMatch: true,
    normalizedExactMatch: true,
    containment: 1,
    editSimilarity: 1,
    jaroWinkler: 1,
    tokenSimilarity: 1,
  };
  const rankedResult = { result: first, score: 100, metrics };

  return {
    input: { mark: 'Caf\u00e9 Alpha', enrichmentLimit: 1 },
    plan,
    execution: {
      plan,
      queries: [
        {
          query: exactQuery,
          totalResults: 1,
          totalPages: 1,
          results: [first],
        },
        {
          query: radicalQuery,
          totalResults: 3,
          totalPages: 1,
          results: [first, second, third],
        },
      ],
      uniqueResults: [first, second, third],
      statistics: {
        totalQueries: 2,
        totalOccurrences: 4,
        totalUniqueResults: 3,
      },
    },
    ranking: {
      targetMark: 'Caf\u00e9 Alpha',
      normalizedTargetMark: 'CAFE ALPHA',
      results: [
        rankedResult,
        {
          result: second,
          score: 90,
          metrics: { ...metrics, exactMatch: false },
        },
        {
          result: third,
          score: 70,
          metrics: {
            ...metrics,
            exactMatch: false,
            normalizedExactMatch: false,
          },
        },
      ],
    },
    selectedCandidates: [{ rank: 1, rankedResult }],
    enrichedCandidates: [
      {
        rank: 1,
        rankedResult,
        detail: detail(),
        matchedOrigin: exactQuery,
      },
    ],
    statistics: {
      plannedQueries: 2,
      totalOccurrences: 4,
      uniqueResults: 3,
      rankedResults: 3,
      selectedCandidates: 1,
      enrichedCandidates: 1,
    },
    logicalBudget: {
      estimatedEnrichmentCandidates: 1,
      estimatedMaximumRelocationSearches: 2,
      estimatedDetailRequests: 1,
    },
  };
};

const buildBundle = (analysis = buildAnalysis()) =>
  buildTrademarkAnalysisEvidenceBundle(analysis, { collectedAt });

describe('buildTrademarkAnalysisEvidenceBundle', () => {
  it('cria metadata versionada com identidade e fonte factual', () => {
    expect(buildBundle().metadata).toEqual({
      evidenceSchemaVersion: '1.0',
      collectedAt,
      source: 'INPI BuscaWeb',
      mark: 'Caf\u00e9 Alpha',
      normalizedMark: 'CAF\u00c9 ALPHA',
    });
  });

  it('representa zero resultados sem criar fatos', () => {
    const analysis = buildAnalysis();
    analysis.plan.queries = [];
    analysis.execution.queries = [];
    analysis.execution.uniqueResults = [];
    analysis.enrichedCandidates = [];

    const bundle = buildBundle(analysis);

    expect(bundle.searchPlan).toEqual([]);
    expect(bundle.executedSearches).toEqual([]);
    expect(bundle.uniqueResults).toEqual([]);
    expect(bundle.detailedProcesses).toEqual([]);
    expect(bundle.statistics).toEqual({
      plannedSearches: 0,
      executedSearches: 0,
      totalOccurrences: 0,
      uniqueProcesses: 0,
      detailedProcesses: 0,
      undetailedProcesses: 0,
    });
  });

  it('preserva todas as buscas planejadas e executadas', () => {
    const bundle = buildBundle();

    expect(bundle.searchPlan).toEqual([exactQuery, radicalQuery]);
    expect(bundle.executedSearches).toHaveLength(2);
    expect(bundle.executedSearches.map(({ term, mode, reason }) => ({
      term,
      mode,
      reason,
    }))).toEqual([exactQuery, radicalQuery]);
    expect(bundle.statistics).toMatchObject({
      plannedSearches: 2,
      executedSearches: 2,
      totalOccurrences: 4,
    });
  });

  it('preserva ocorrencias repetidas em buscas distintas para auditoria', () => {
    const bundle = buildBundle();

    expect(bundle.executedSearches[0]?.results[0]?.processNumber).toBe(
      '900000001',
    );
    expect(bundle.executedSearches[1]?.results[0]?.processNumber).toBe(
      '900000001',
    );
  });

  it('preserva uma unica entrada consolidada por processNumber', () => {
    const bundle = buildBundle();

    expect(bundle.uniqueResults.map((item) => item.processNumber)).toEqual([
      '900000001',
      '900000002',
      '900000003',
    ]);
    expect(bundle.statistics.uniqueProcesses).toBe(3);
  });

  it('preserva todas as origens do resultado consolidado sem duplica-las', () => {
    const analysis = buildAnalysis();
    analysis.execution.uniqueResults[0]?.origins.push({ ...exactQuery });

    const first = buildBundle(analysis).uniqueResults[0];

    expect(first?.provenance).toHaveLength(2);
    expect(first?.provenance).toEqual([
      {
        source: 'INPI BuscaWeb',
        searchTerm: 'CAF\u00c9 ALPHA',
        searchMode: 'exact',
        reason: 'full-mark-exact',
        processNumber: '900000001',
        collectedAt,
      },
      {
        source: 'INPI BuscaWeb',
        searchTerm: 'CAF\u00c9 ALPHA',
        searchMode: 'radical',
        reason: 'full-mark-radical',
        processNumber: '900000001',
        collectedAt,
      },
    ]);
  });

  it('inclui todos os processos unicos, nao apenas os selecionados', () => {
    const analysis = buildAnalysis();

    expect(analysis.selectedCandidates).toHaveLength(1);
    expect(buildBundle(analysis).uniqueResults).toHaveLength(3);
  });

  it('preserva o detalhe completo efetivamente coletado', () => {
    const detailed = buildBundle().detailedProcesses[0];

    expect(detailed).toMatchObject({
      processNumber: '900000001',
      mark: 'CAF\u00c9 ALPHA',
      status: 'Registro em vigor',
      presentation: 'Nominativa',
      nature: 'Produto e/ou servico',
      holder: 'TITULAR 900000001',
      filingDate: '01/02/2020',
      concessionDate: '03/04/2023',
      validityDate: '03/04/2033',
      representative: 'REPRESENTANTE PUBLICO',
      specifications: ['Educacao', 'Treinamento', 'Telecomunicacoes'],
    });
    expect(detailed?.classes).toHaveLength(2);
    expect(detailed?.publications).toHaveLength(2);
    expect(detailed?.petitions).toEqual([
      {
        protocolNumber: '850240000001',
        date: '20/05/2023',
        service: 'Cumprimento de exigencia',
        petitionParty: 'PARTE PUBLICA DA PETICAO',
      },
    ]);
  });

  it('mantem processos nao detalhados no conjunto unico', () => {
    const bundle = buildBundle();

    expect(bundle.detailedProcesses.map((item) => item.processNumber)).toEqual([
      '900000001',
    ]);
    expect(bundle.uniqueResults).toHaveLength(3);
    expect(bundle.statistics).toMatchObject({
      detailedProcesses: 1,
      undetailedProcesses: 2,
    });
  });

  it('omite opcionais ausentes e preserva collections vazias', () => {
    const analysis = buildAnalysis();
    const detailWithoutOptionals = detail();
    delete detailWithoutOptionals.concessionDate;
    delete detailWithoutOptionals.validityDate;
    delete detailWithoutOptionals.representative;
    detailWithoutOptionals.classes = [];
    detailWithoutOptionals.publications = [];
    detailWithoutOptionals.petitions = [];
    analysis.enrichedCandidates[0]!.detail = detailWithoutOptionals;

    const detailed = buildBundle(analysis).detailedProcesses[0]!;

    expect(detailed).not.toHaveProperty('concessionDate');
    expect(detailed).not.toHaveProperty('validityDate');
    expect(detailed).not.toHaveProperty('representative');
    expect(detailed.classes).toEqual([]);
    expect(detailed.specifications).toEqual([]);
    expect(detailed.publications).toEqual([]);
    expect(detailed.petitions).toEqual([]);
  });

  it('e JSON-safe e preserva UTF-8', () => {
    const bundle = buildBundle();
    const serialized = serializeTrademarkAnalysisEvidenceBundle(bundle);

    expect(() => JSON.stringify(bundle)).not.toThrow();
    expect(JSON.parse(serialized)).toEqual(bundle);
    expect(Buffer.from(serialized, 'utf8').toString('utf8')).toBe(serialized);
    expect(serialized).toContain('CAF\u00c9 ALPHA');
  });

  it('serializa deterministicamente sem depender da ordem das chaves', () => {
    const bundle = buildBundle();
    const reversed = Object.fromEntries(
      Object.entries(bundle).reverse(),
    ) as unknown as typeof bundle;

    expect(serializeTrademarkAnalysisEvidenceBundle(reversed)).toBe(
      serializeTrademarkAnalysisEvidenceBundle(bundle),
    );
  });

  it('nao muta a analise ou suas collections', () => {
    const analysis = buildAnalysis();
    const snapshot = structuredClone(analysis);

    buildBundle(analysis);

    expect(analysis).toEqual(snapshot);
  });

  it('remove campos internos por construcao mesmo quando presentes em runtime', () => {
    const analysis = buildAnalysis();
    Object.assign(analysis.execution.uniqueResults[0]!, {
      CodPedido: 'interno',
      session: 'segredo',
      cookies: ['segredo'],
      rawHtml: '<html>segredo</html>',
      href: '/interno',
      generation: 7,
      client: { secret: true },
      apiKey: 'secret-key',
      internalMetadata: new WeakMap(),
    });
    Object.assign(analysis.enrichedCandidates[0]!.detail, {
      rawHtml: '<html>detalhe</html>',
      internalHref: '/detalhe',
    });

    const serialized = serializeTrademarkAnalysisEvidenceBundle(
      buildBundle(analysis),
    ).toLowerCase();

    for (const forbidden of [
      'codpedido',
      'session',
      'cookies',
      'rawhtml',
      'href',
      'weakmap',
      'generation',
      'client',
      'apikey',
      'secret-key',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('nao realiza acesso de rede', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      buildBundle();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejeita timestamp nao deterministico ou invalido', () => {
    expect(() =>
      buildTrademarkAnalysisEvidenceBundle(buildAnalysis(), {
        collectedAt: '16/08/2026',
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_COLLECTED_AT' }),
    );
  });

  it('rejeita processNumber duplicado no conjunto consolidado', () => {
    const analysis = buildAnalysis();
    analysis.execution.uniqueResults.push(
      structuredClone(analysis.execution.uniqueResults[0]!),
    );

    expect(() => buildBundle(analysis)).toThrowError(
      expect.objectContaining({ code: 'DUPLICATE_PROCESS_NUMBER' }),
    );
  });

  it('rejeita detalhe que nao corresponde a resultado consolidado', () => {
    const analysis = buildAnalysis();
    analysis.enrichedCandidates[0]!.detail = detail('999999999');

    expect(() => buildBundle(analysis)).toThrowError(
      expect.objectContaining({ code: 'DETAIL_WITHOUT_SEARCH_RESULT' }),
    );
    expect(() => buildBundle(analysis)).toThrow(TrademarkEvidenceError);
  });
});
