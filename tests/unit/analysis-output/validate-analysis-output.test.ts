import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisOutputValidationError,
  buildTrademarkAnalysisPrompt,
  trademarkAnalysisOutputValidationPolicy,
  validateTrademarkPreliminaryAnalysisOutput,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisContextCandidate,
  type TrademarkAnalysisPrompt,
} from '../../../src/index.js';

const buildContextCandidate = (
  rank: number,
  options: { optionalFacts?: boolean; emptyClasses?: boolean } = {},
): TrademarkAnalysisContextCandidate => ({
  rank,
  processNumber: `90000000${rank}`,
  mark: rank === 1 ? 'ALPHA' : `ALPHA ${rank}`,
  status: 'Registro em vigor',
  presentation: 'Nominativa',
  nature: 'Produto e/ou serviço',
  holder: `TITULAR ${rank}`,
  filingDate: '01/01/2020',
  ...(options.optionalFacts
    ? {
        concessionDate: '01/01/2022',
        validityDate: '01/01/2032',
        representative: 'REPRESENTANTE EXEMPLO',
      }
    : {}),
  nominativeSimilarity: {
    scoreType: 'computational-nominative-similarity',
    score: rank === 1 ? 100 : 80,
    exactMatch: rank === 1,
    normalizedExactMatch: rank === 1,
    metrics: {
      containment: rank === 1 ? 1 : 0.8,
      editSimilarity: rank === 1 ? 1 : 0.8,
      jaroWinkler: rank === 1 ? 1 : 0.9,
      tokenSimilarity: rank === 1 ? 1 : 0.8,
    },
  },
  provenance: {
    appearedInExactSearch: rank === 1,
    appearedInRadicalSearch: true,
    appearedInCandidateCoreSearch: false,
    origins: [
      {
        term: 'ALPHA',
        mode: rank === 1 ? 'exact' : 'radical',
        reason: rank === 1 ? 'full-mark-exact' : 'full-mark-radical',
      },
    ],
  },
  classes: options.emptyClasses
    ? []
    : [
        {
          code: '09',
          system: 'nice',
          specifications: {
            items: ['Software'],
            included: 1,
            total: 1,
            truncated: false,
          },
        },
      ],
  publications: {
    items: [],
    included: 0,
    total: 0,
    truncated: false,
  },
  petitions: {
    items: [],
    included: 0,
    total: 0,
    truncated: false,
  },
});

interface PromptOptions {
  candidates?: TrademarkAnalysisContextCandidate[];
  businessDescription?: string;
  totalCandidates?: number;
}

const buildPrompt = (options: PromptOptions = {}): TrademarkAnalysisPrompt => {
  const candidates = options.candidates ?? [buildContextCandidate(1)];
  const total = options.totalCandidates ?? candidates.length;
  const context: TrademarkAnalysisContext = {
    schemaVersion: '1.0',
    subject: {
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
      ...(options.businessDescription !== undefined
        ? { businessDescription: options.businessDescription }
        : {}),
    },
    search: {
      plannedQueries: 2,
      occurrences: total * 2,
      uniqueResults: total,
      candidatesAnalyzed: total,
    },
    candidates: {
      items: candidates,
      included: candidates.length,
      total,
      truncated: candidates.length < total,
    },
  };
  return buildTrademarkAnalysisPrompt(context);
};

const buildDimension = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  level: 'indeterminate',
  factualBasis: [],
  conciseInference: 'Dados insuficientes para conclusão.',
  ...overrides,
});

const buildAssessment = (
  candidate = buildContextCandidate(1),
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  rank: candidate.rank,
  processNumber: candidate.processNumber,
  mark: candidate.mark,
  attentionLevel: 'indeterminate',
  rationale: 'Avaliação preliminar.',
  evidenceReferences: [],
  ...overrides,
});

interface OutputOptions {
  subject?: unknown;
  candidates?: unknown;
  overallAttention?: unknown;
  favorablePoints?: unknown;
  attentionPoints?: unknown;
  limitations?: unknown;
  extra?: Record<string, unknown>;
}

const buildOutput = (options: OutputOptions = {}): Record<string, unknown> => ({
  outputSchemaVersion: '1.0',
  subject: options.subject ?? { mark: 'ALPHA' },
  summary: 'Pré-análise estruturalmente válida.',
  candidates: options.candidates ?? [],
  favorablePoints: options.favorablePoints ?? [],
  attentionPoints: options.attentionPoints ?? [],
  overallAttention:
    options.overallAttention ??
    {
      level: 'indeterminate',
      rationale: 'Dados insuficientes para uma conclusão.',
      factualBasis: [],
    },
  limitations: options.limitations ?? [],
  ...options.extra,
});

const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('validateTrademarkPreliminaryAnalysisOutput', () => {
  it('aceita output mínimo válido', () => {
    const result = validateTrademarkPreliminaryAnalysisOutput(
      buildPrompt(),
      buildOutput(),
    );

    expect(result).toEqual(buildOutput());
  });

  it('aceita output completo válido', () => {
    const candidate = buildContextCandidate(1, { optionalFacts: true });
    const prompt = buildPrompt({
      candidates: [candidate],
      businessDescription: 'Cursos de idiomas',
    });
    const dimension = buildDimension({
      level: 'attention',
      factualBasis: ['Marca nominativamente idêntica.'],
      conciseInference: 'A semelhança nominativa merece atenção.',
    });
    const output = buildOutput({
      subject: {
        mark: 'ALPHA',
        businessDescription: 'Cursos de idiomas',
      },
      candidates: [
        buildAssessment(candidate, {
          nominativeAssessment: dimension,
          phoneticAssessment: dimension,
          conceptualAssessment: dimension,
          goodsServicesAssessment: dimension,
          proceduralObservations: dimension,
          attentionLevel: 'high',
          evidenceReferences: [
            {
              processNumber: candidate.processNumber,
              fields: [
                'mark',
                'status',
                'classes',
                'classSpecifications',
                'concessionDate',
              ],
            },
          ],
        }),
      ],
      favorablePoints: ['Ponto favorável observado.'],
      attentionPoints: ['Ponto de atenção observado.'],
      limitations: ['Resultado preliminar.'],
      overallAttention: {
        level: 'high',
        rationale: 'Há elementos que merecem atenção.',
        factualBasis: ['Existe candidato conhecido.'],
      },
    });

    expect(
      validateTrademarkPreliminaryAnalysisOutput(prompt, output),
    ).toEqual(output);
  });

  it('rejeita outputSchemaVersion não suportada', () => {
    const output = { ...buildOutput(), outputSchemaVersion: '2.0' };

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), output),
    ).toThrowError(
      expect.objectContaining({
        code: 'UNSUPPORTED_OUTPUT_SCHEMA_VERSION',
        path: '$.outputSchemaVersion',
      }),
    );
  });

  it.each([null, [], 'json', 1, true])(
    'rejeita output não objeto: %s',
    (value) => {
      expect(() =>
        validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), value),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_OUTPUT' }));
    },
  );

  it('rejeita subject não objeto', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ subject: 'ALPHA' }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SUBJECT' }));
  });

  it('rejeita marca do subject divergente', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ subject: { mark: 'BETA' } }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_SUBJECT', path: '$.subject.mark' }),
    );
  });

  it('aceita businessDescription coerente com o contexto', () => {
    const prompt = buildPrompt({ businessDescription: 'Cursos de idiomas' });
    const output = buildOutput({
      subject: { mark: 'ALPHA', businessDescription: 'Cursos de idiomas' },
    });

    expect(validateTrademarkPreliminaryAnalysisOutput(prompt, output).subject)
      .toHaveProperty('businessDescription', 'Cursos de idiomas');
  });

  it('permite omitir businessDescription mesmo quando existe no contexto', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt({ businessDescription: 'Cursos de idiomas' }),
        buildOutput(),
      ),
    ).not.toThrow();
  });

  it('rejeita businessDescription presente com undefined', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({
          subject: { mark: 'ALPHA', businessDescription: undefined },
        }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SUBJECT' }));
  });

  it('rejeita businessDescription inventada ou divergente', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({
          subject: { mark: 'ALPHA', businessDescription: 'Descrição inventada' },
        }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SUBJECT' }));
  });

  it('aceita candidato conhecido', () => {
    const candidate = buildContextCandidate(1);
    const output = buildOutput({ candidates: [buildAssessment(candidate)] });

    expect(
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt({ candidates: [candidate] }),
        output,
      ).candidates,
    ).toHaveLength(1);
  });

  it('rejeita candidato inexistente', () => {
    const assessment = buildAssessment(buildContextCandidate(1), {
      processNumber: '999999999',
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_PROCESS_NUMBER' }),
    );
  });

  it('rejeita processNumber duplicado', () => {
    const assessment = buildAssessment();

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment, cloneJson(assessment)] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'DUPLICATE_CANDIDATE' }));
  });

  it('rejeita rank divergente', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [buildAssessment(undefined, { rank: 99 })] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_CANDIDATE' }));
  });

  it('rejeita mark divergente no candidato', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({
          candidates: [buildAssessment(undefined, { mark: 'BETA' })],
        }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_CANDIDATE' }));
  });

  it.each(['low', 'moderate', 'high', 'indeterminate'])(
    'aceita attentionLevel %s',
    (attentionLevel) => {
      const output = buildOutput({
        candidates: [buildAssessment(undefined, { attentionLevel })],
      });

      expect(() =>
        validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), output),
      ).not.toThrow();
    },
  );

  it('rejeita attentionLevel fora do contrato', () => {
    const output = buildOutput({
      candidates: [buildAssessment(undefined, { attentionLevel: 'critical' })],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), output),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_ATTENTION_LEVEL' }),
    );
  });

  it('aceita ausência de dimensões opcionais', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [buildAssessment()] }),
      ),
    ).not.toThrow();
  });

  it('rejeita dimensão presente com undefined em vez de removê-la', () => {
    const assessment = buildAssessment(undefined, {
      nominativeAssessment: undefined,
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DIMENSION' }));
  });

  it.each(['supporting', 'attention', 'neutral', 'indeterminate'])(
    'aceita dimensão com level %s',
    (level) => {
      const assessment = buildAssessment(undefined, {
        nominativeAssessment: buildDimension({ level }),
      });

      expect(() =>
        validateTrademarkPreliminaryAnalysisOutput(
          buildPrompt(),
          buildOutput({ candidates: [assessment] }),
        ),
      ).not.toThrow();
    },
  );

  it('rejeita dimensão que não é objeto', () => {
    const assessment = buildAssessment(undefined, {
      phoneticAssessment: 'indeterminate',
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DIMENSION' }));
  });

  it('rejeita level dimensional inválido', () => {
    const assessment = buildAssessment(undefined, {
      conceptualAssessment: buildDimension({ level: 'critical' }),
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DIMENSION' }));
  });

  it('aceita factualBasis com strings não vazias', () => {
    const assessment = buildAssessment(undefined, {
      goodsServicesAssessment: buildDimension({
        factualBasis: ['Classe 09 presente.', 'Software especificado.'],
      }),
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).not.toThrow();
  });

  it('rejeita factualBasis que não é array', () => {
    const assessment = buildAssessment(undefined, {
      proceduralObservations: buildDimension({ factualBasis: 'Status atual' }),
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_FACTUAL_BASIS' }),
    );
  });

  it.each(['', '   '])('rejeita item vazio em factualBasis: %j', (item) => {
    const assessment = buildAssessment(undefined, {
      nominativeAssessment: buildDimension({ factualBasis: [item] }),
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_FACTUAL_BASIS' }),
    );
  });

  it('rejeita factualBasis com duplicação exata', () => {
    const assessment = buildAssessment(undefined, {
      nominativeAssessment: buildDimension({ factualBasis: ['Fato', 'Fato'] }),
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_FACTUAL_BASIS' }),
    );
  });

  it.each([null, '', '   ', 123])(
    'rejeita conciseInference inválida: %s',
    (conciseInference) => {
      const assessment = buildAssessment(undefined, {
        nominativeAssessment: buildDimension({ conciseInference }),
      });

      expect(() =>
        validateTrademarkPreliminaryAnalysisOutput(
          buildPrompt(),
          buildOutput({ candidates: [assessment] }),
        ),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_INFERENCE' }));
    },
  );

  it('aceita evidenceReference válida para o mesmo candidato', () => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: ['mark', 'status'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).not.toThrow();
  });

  it('rejeita processNumber de evidência inexistente', () => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '999999999', fields: ['mark'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_EVIDENCE_PROCESS' }),
    );
  });

  it('rejeita referência cruzada entre candidatos conhecidos', () => {
    const candidates = [buildContextCandidate(1), buildContextCandidate(2)];
    const assessment = buildAssessment(candidates[0], {
      evidenceReferences: [
        { processNumber: '900000002', fields: ['mark'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt({ candidates }),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_EVIDENCE_REFERENCE' }),
    );
  });

  it.each([
    'mark',
    'status',
    'presentation',
    'nature',
    'holder',
    'filingDate',
    'nominativeSimilarity',
    'provenance',
    'classes',
    'classSpecifications',
    'publications',
    'petitions',
  ])('aceita evidence field permitido: %s', (field) => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: [field] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).not.toThrow();
  });

  it.each([
    'secret',
    'CodPedido',
    'WeakMap',
    'generation',
    'cookie',
    'session',
    'rawHtml',
    'internalId',
    'href',
  ])('rejeita evidence field não permitido: %s', (field) => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: [field] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_EVIDENCE_FIELD' }),
    );
  });

  it('não confia em vocabulário de evidência mutado em runtime', () => {
    const prompt = buildPrompt();
    const allowedFields = prompt.outputContract.evidenceReference
      .allowedFields as unknown as string[];
    allowedFields.push('secret');
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: ['secret'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        prompt,
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_EVIDENCE_FIELD' }),
    );
  });

  it('rejeita evidence field opcional ausente do candidato', () => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: ['concessionDate'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_EVIDENCE_REFERENCE' }),
    );
  });

  it('aceita referência a coleção publications mesmo vazia', () => {
    const assessment = buildAssessment(undefined, {
      evidenceReferences: [
        { processNumber: '900000001', fields: ['publications'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).not.toThrow();
  });

  it('rejeita classSpecifications quando nenhuma classe existe', () => {
    const candidate = buildContextCandidate(1, { emptyClasses: true });
    const assessment = buildAssessment(candidate, {
      evidenceReferences: [
        { processNumber: candidate.processNumber, fields: ['classSpecifications'] },
      ],
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt({ candidates: [candidate] }),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_EVIDENCE_REFERENCE' }),
    );
  });

  it('aceita overallAttention válida', () => {
    const output = buildOutput({
      overallAttention: {
        level: 'moderate',
        rationale: 'Atenção preliminar moderada.',
        factualBasis: ['Há candidato conhecido.'],
      },
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), output),
    ).not.toThrow();
  });

  it('rejeita overallAttention inválida', () => {
    const output = buildOutput({
      overallAttention: { level: 'critical', rationale: '', factualBasis: [] },
    });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), output),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_ATTENTION_LEVEL' }),
    );
  });

  it('valida favorablePoints como array de strings', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ favorablePoints: ['Válido', 1] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_STRING_COLLECTION' }),
    );
  });

  it('valida attentionPoints como array de strings não vazias', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ attentionPoints: [''] }),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_STRING_COLLECTION' }),
    );
  });

  it('aceita limitations vazias', () => {
    expect(
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ limitations: [] }),
      ).limitations,
    ).toEqual([]);
  });

  it('rejeita limitations inválidas', () => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ limitations: 'Nenhuma' }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LIMITATIONS' }));
  });

  it('aceita contexto e output com zero candidatos', () => {
    const result = validateTrademarkPreliminaryAnalysisOutput(
      buildPrompt({ candidates: [] }),
      buildOutput({ candidates: [] }),
    );

    expect(result.candidates).toEqual([]);
  });

  it('aceita múltiplos candidatos conhecidos', () => {
    const candidates = [buildContextCandidate(1), buildContextCandidate(2)];
    const result = validateTrademarkPreliminaryAnalysisOutput(
      buildPrompt({ candidates }),
      buildOutput({ candidates: candidates.map((item) => buildAssessment(item)) }),
    );

    expect(result.candidates.map(({ processNumber }) => processNumber)).toEqual([
      '900000001',
      '900000002',
    ]);
  });

  it('permite avaliar apenas subconjunto dos candidatos', () => {
    const candidates = [buildContextCandidate(1), buildContextCandidate(2)];
    const result = validateTrademarkPreliminaryAnalysisOutput(
      buildPrompt({ candidates }),
      buildOutput({ candidates: [buildAssessment(candidates[1])] }),
    );

    expect(result.candidates).toHaveLength(1);
    expect(trademarkAnalysisOutputValidationPolicy.candidateCoverage).toBe(
      'subset',
    );
  });

  it('aceita indeterminate em contexto truncado', () => {
    const prompt = buildPrompt({ totalCandidates: 3 });
    const output = buildOutput({
      candidates: [
        buildAssessment(undefined, { attentionLevel: 'indeterminate' }),
      ],
      overallAttention: {
        level: 'indeterminate',
        rationale: 'O contexto está truncado.',
        factualBasis: [],
      },
      limitations: ['Nem todos os candidatos foram incluídos.'],
    });

    expect(
      validateTrademarkPreliminaryAnalysisOutput(prompt, output)
        .overallAttention.level,
    ).toBe('indeterminate');
  });

  it('é determinístico para o mesmo prompt e valor', () => {
    const prompt = buildPrompt();
    const value = buildOutput({ candidates: [buildAssessment()] });

    expect(validateTrademarkPreliminaryAnalysisOutput(prompt, value)).toEqual(
      validateTrademarkPreliminaryAnalysisOutput(prompt, value),
    );
  });

  it('não modifica o value original', () => {
    const value = buildOutput({ candidates: [buildAssessment()] });
    const before = cloneJson(value);

    validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), value);

    expect(value).toEqual(before);
  });

  it('retorna nova estrutura simples e JSON-safe', () => {
    const value = buildOutput({ candidates: [buildAssessment()] });
    const result = validateTrademarkPreliminaryAnalysisOutput(
      buildPrompt(),
      value,
    );

    expect(result).not.toBe(value);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it.each([
    new Date('2024-01-01T00:00:00.000Z'),
    new Map([['outputSchemaVersion', '1.0']]),
    new Set(['outputSchemaVersion']),
    () => buildOutput(),
  ])('rejeita valor complexo não JSON-safe', (value) => {
    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), value),
    ).toThrowError(AnalysisOutputValidationError);
  });

  it('rejeita referência circular', () => {
    const value = buildOutput();
    value.subject = value;

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), value),
    ).toThrowError(AnalysisOutputValidationError);
  });

  it('não possui dependência ou configuração de provider', () => {
    const sourceDirectory = join(process.cwd(), 'src', 'analysis-output');
    const source = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(sourceDirectory, name), 'utf8'))
      .join('\n');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map(
      (match) => match[1],
    );

    expect(imports.every((specifier) => specifier?.startsWith('.'))).toBe(true);
    expect(source).not.toMatch(
      /\bmodel\s*:|\bapiKey\b|\btemperature\b|\bmax_tokens\b|\bresponse_format\b/iu,
    );
  });

  it('não realiza chamada de rede', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), buildOutput());
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('não tenta fazer parse de string JSON', () => {
    const serialized = JSON.stringify(buildOutput());

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), serialized),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OUTPUT' }));
  });

  it('não faz auto-repair de enum inválido', () => {
    const value = buildOutput({
      candidates: [
        buildAssessment(undefined, { attentionLevel: 'very-high' }),
      ],
    });
    const before = cloneJson(value);

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), value),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_ATTENTION_LEVEL' }),
    );
    expect(value).toEqual(before);
  });

  it.each([
    'riskScore',
    'CodPedido',
    'session',
    'rawHtml',
    'internalId',
    'href',
  ])('rejeita campo adicional fora do contrato: %s', (field) => {
    const assessment = buildAssessment(undefined, { [field]: 'interno' });

    expect(() =>
      validateTrademarkPreliminaryAnalysisOutput(
        buildPrompt(),
        buildOutput({ candidates: [assessment] }),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_CANDIDATE' }));
  });

  it('expõe erro curto sem carregar o valor completo', () => {
    try {
      validateTrademarkPreliminaryAnalysisOutput(buildPrompt(), null);
      throw new Error('Era esperado erro de validação.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisOutputValidationError);
      expect(error).toMatchObject({
        code: 'INVALID_OUTPUT',
        path: '$',
        expected: 'object',
        received: 'null',
      });
      expect(error).not.toHaveProperty('value');
    }
  });
});
