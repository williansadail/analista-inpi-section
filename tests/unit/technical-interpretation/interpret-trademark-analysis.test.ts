import { describe, expect, it, vi } from 'vitest';

import {
  interpretTrademarkAnalysis,
  TechnicalInterpretationError,
  type EnrichedTrademarkCandidate,
  type ExecutedTrademarkResult,
  type RankedTrademarkResult,
  type SelectedTrademarkCandidate,
  type TrademarkAnalysis,
  type TrademarkClass,
  type TrademarkPetition,
  type TrademarkProcessDetail,
  type TrademarkPublication,
  type TrademarkResultOrigin,
  type TrademarkSimilarityMetrics,
} from '../../../src/index.js';

const exactOrigin: TrademarkResultOrigin = {
  term: 'TARGET',
  mode: 'exact',
  reason: 'full-mark-exact',
};
const radicalOrigin: TrademarkResultOrigin = {
  term: 'TARGET',
  mode: 'radical',
  reason: 'full-mark-radical',
};
const coreOrigin: TrademarkResultOrigin = {
  term: 'CORE',
  mode: 'radical',
  reason: 'candidate-core',
};

const niceClass = (
  overrides: Partial<TrademarkClass> = {},
): TrademarkClass => ({
  code: '09',
  system: 'nice',
  specifications: ['Software para aprendizagem'],
  ...overrides,
});

const nationalClass = (
  overrides: Partial<TrademarkClass> = {},
): TrademarkClass => ({
  code: '38.10',
  system: 'national',
  specifications: ['Serviços de comunicação'],
  ...overrides,
});

const publicationWithCode = (): TrademarkPublication => ({
  rpi: '2800',
  date: '01/01/2024',
  dispatchCode: '123',
  dispatchDescription: 'Descrição observada',
  complement: 'Complemento observado',
});

const publicationWithoutCode = (): TrademarkPublication => ({
  rpi: '2801',
  date: '08/01/2024',
  dispatchDescription: 'Publicação sem código observado',
  complement: '',
});

const petition = (): TrademarkPetition => ({
  protocolNumber: '850240000001',
  date: '02/01/2024',
  service: 'Serviço observado',
  client: 'CLIENTE EXEMPLO',
});

const exactMetrics = (
  overrides: Partial<TrademarkSimilarityMetrics> = {},
): TrademarkSimilarityMetrics => ({
  exactMatch: true,
  normalizedExactMatch: true,
  containment: 1,
  editSimilarity: 1,
  jaroWinkler: 1,
  tokenSimilarity: 1,
  ...overrides,
});

interface CandidateSpec {
  processNumber?: string;
  mark?: string;
  score?: number;
  metrics?: TrademarkSimilarityMetrics;
  origins?: TrademarkResultOrigin[];
  detail?: Partial<TrademarkProcessDetail>;
}

interface BuiltCandidate {
  ranked: RankedTrademarkResult;
  selected: SelectedTrademarkCandidate;
  enriched: EnrichedTrademarkCandidate;
  detail: TrademarkProcessDetail;
}

const buildCandidate = (
  spec: CandidateSpec,
  index: number,
): BuiltCandidate => {
  const processNumber = spec.processNumber ?? `90000000${index + 1}`;
  const mark = spec.mark ?? 'TARGET';
  const origins = spec.origins ?? [exactOrigin];
  const result: ExecutedTrademarkResult = {
    processNumber,
    priority: '01/01/2020',
    mark,
    status: 'Situação observada',
    holder: 'TITULAR EXEMPLO',
    class: '09',
    origins,
  };
  const ranked: RankedTrademarkResult = {
    result,
    score: spec.score ?? 100,
    metrics: spec.metrics ?? exactMetrics(),
  };
  const detail: TrademarkProcessDetail = {
    processNumber,
    mark,
    status: 'Situação observada',
    presentation: 'Nominativa',
    nature: 'Produto e/ou serviço',
    holder: 'TITULAR EXEMPLO',
    filingDate: '01/01/2020',
    classes: [niceClass()],
    publications: [],
    petitions: [],
    ...spec.detail,
  };
  const rank = index + 1;
  const selected: SelectedTrademarkCandidate = { rank, rankedResult: ranked };
  const enriched: EnrichedTrademarkCandidate = {
    rank,
    rankedResult: ranked,
    detail,
    matchedOrigin: origins[0] ?? exactOrigin,
  };
  return { ranked, selected, enriched, detail };
};

const buildAnalysis = (...specs: CandidateSpec[]): TrademarkAnalysis => {
  const candidates = specs.map(buildCandidate);
  const plan = {
    originalMark: 'TARGET',
    normalizedMark: 'TARGET',
    queries: [exactOrigin, radicalOrigin],
  };
  const uniqueResults = candidates.map(({ ranked }) => ranked.result);
  const selectedCandidates = candidates.map(({ selected }) => selected);
  const enrichedCandidates = candidates.map(({ enriched }) => enriched);
  const totalOccurrences = uniqueResults.length * 2;

  return {
    input: { mark: 'TARGET', enrichmentLimit: Math.max(1, specs.length) },
    plan,
    execution: {
      plan,
      queries: [],
      uniqueResults,
      statistics: {
        totalQueries: 2,
        totalOccurrences,
        totalUniqueResults: uniqueResults.length,
      },
    },
    ranking: {
      targetMark: 'TARGET',
      normalizedTargetMark: 'TARGET',
      results: candidates.map(({ ranked }) => ranked),
    },
    selectedCandidates,
    enrichedCandidates,
    statistics: {
      plannedQueries: 2,
      totalOccurrences,
      uniqueResults: uniqueResults.length,
      rankedResults: uniqueResults.length,
      selectedCandidates: selectedCandidates.length,
      enrichedCandidates: enrichedCandidates.length,
    },
    logicalBudget: {
      estimatedEnrichmentCandidates: selectedCandidates.length,
      estimatedMaximumRelocationSearches: selectedCandidates.reduce(
        (total, { rankedResult }) => total + rankedResult.result.origins.length,
        0,
      ),
      estimatedDetailRequests: selectedCandidates.length,
    },
  };
};

describe('interpretTrademarkAnalysis', () => {
  it('resume um candidato com igualdade exata', () => {
    const interpretation = interpretTrademarkAnalysis(buildAnalysis({}));
    const candidate = interpretation.candidateSummaries[0];

    expect(candidate?.rank).toBe(1);
    expect(candidate?.nominativeSimilarity).toMatchObject({
      candidateMark: 'TARGET',
      similarityScore: 100,
      similarityMetrics: {
        exactMatch: true,
        normalizedExactMatch: true,
      },
    });
  });

  it('preserva igualdade apenas normalizada', () => {
    const metrics = exactMetrics({ exactMatch: false });
    const interpretation = interpretTrademarkAnalysis(
      buildAnalysis({ mark: 'TARGET-', score: 98, metrics }),
    );

    expect(
      interpretation.candidateSummaries[0]?.nominativeSimilarity,
    ).toMatchObject({
      candidateMark: 'TARGET-',
      similarityScore: 98,
      similarityMetrics: {
        exactMatch: false,
        normalizedExactMatch: true,
      },
    });
  });

  it('resume múltiplos candidatos', () => {
    const interpretation = interpretTrademarkAnalysis(
      buildAnalysis(
        { processNumber: '900000001' },
        { processNumber: '900000002', mark: 'TARGET PLUS', score: 80 },
      ),
    );

    expect(interpretation.candidateSummaries).toHaveLength(2);
  });

  it('organiza múltiplas classes sem classificá-las como conflito', () => {
    const classes = [niceClass(), nationalClass()];
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { classes } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.classes).toEqual(classes);
    expect(candidate?.derivedSignals).toMatchObject({
      classCount: 2,
      hasMultipleClasses: true,
    });
    expect(candidate).not.toHaveProperty('classConflict');
  });

  it('preserva classe do sistema nacional', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { classes: [nationalClass()] } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.classes[0]?.system).toBe('national');
  });

  it('preserva classe do sistema Nice', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { classes: [niceClass()] } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.classes[0]?.system).toBe('nice');
  });

  it('preserva edition, status e especificações da classe', () => {
    const item = niceClass({
      edition: '11',
      status: 'Vide situação do processo',
      specifications: ['Item A', 'Item B'],
    });
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { classes: [item] } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.classes[0]).toEqual(item);
  });

  it('resume publicações vazias sem inferência cronológica', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { publications: [] } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.publications).toEqual([]);
    expect(candidate?.derivedSignals.publicationsCount).toBe(0);
    expect(candidate).not.toHaveProperty('mostRecentPublication');
  });

  it('preserva publicações e seus despachos existentes', () => {
    const publications = [publicationWithCode(), publicationWithoutCode()];
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { publications } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.publications).toEqual(publications);
    expect(candidate?.derivedSignals.publicationsCount).toBe(2);
  });

  it('resume petições vazias', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { petitions: [] } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.petitions).toEqual([]);
    expect(candidate?.derivedSignals.petitionsCount).toBe(0);
  });

  it('preserva petições preenchidas sem interpretar o serviço', () => {
    const petitions = [petition()];
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { petitions } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.petitions).toEqual(petitions);
    expect(candidate?.derivedSignals.petitionsCount).toBe(1);
  });

  it('mantém concessionDate ausente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({}),
    ).candidateSummaries[0]?.facts;

    expect(facts).not.toHaveProperty('concessionDate');
  });

  it('preserva concessionDate presente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { concessionDate: '01/02/2022' } }),
    ).candidateSummaries[0]?.facts;

    expect(facts?.concessionDate).toBe('01/02/2022');
  });

  it('mantém validityDate ausente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({}),
    ).candidateSummaries[0]?.facts;

    expect(facts).not.toHaveProperty('validityDate');
  });

  it('preserva validityDate presente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { validityDate: '01/02/2032' } }),
    ).candidateSummaries[0]?.facts;

    expect(facts?.validityDate).toBe('01/02/2032');
  });

  it('mantém representative ausente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({}),
    ).candidateSummaries[0]?.facts;

    expect(facts).not.toHaveProperty('representative');
  });

  it('preserva representative presente', () => {
    const facts = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { representative: 'REPRESENTANTE EXEMPLO' } }),
    ).candidateSummaries[0]?.facts;

    expect(facts?.representative).toBe('REPRESENTANTE EXEMPLO');
  });

  it('deriva proveniência de busca Exata', () => {
    const provenance = interpretTrademarkAnalysis(
      buildAnalysis({ origins: [exactOrigin] }),
    ).candidateSummaries[0]?.provenance;

    expect(provenance).toMatchObject({
      appearedInExactSearch: true,
      appearedInRadicalSearch: false,
      appearedInCandidateCoreSearch: false,
    });
  });

  it('deriva proveniência de busca Radical', () => {
    const provenance = interpretTrademarkAnalysis(
      buildAnalysis({ origins: [radicalOrigin] }),
    ).candidateSummaries[0]?.provenance;

    expect(provenance).toMatchObject({
      appearedInExactSearch: false,
      appearedInRadicalSearch: true,
      appearedInCandidateCoreSearch: false,
    });
  });

  it('deriva proveniência de candidate-core', () => {
    const provenance = interpretTrademarkAnalysis(
      buildAnalysis({ origins: [coreOrigin] }),
    ).candidateSummaries[0]?.provenance;

    expect(provenance).toMatchObject({
      appearedInExactSearch: false,
      appearedInRadicalSearch: true,
      appearedInCandidateCoreSearch: true,
    });
  });

  it('preserva múltiplas origins e agrega seus sinais', () => {
    const origins = [exactOrigin, radicalOrigin, coreOrigin];
    const provenance = interpretTrademarkAnalysis(
      buildAnalysis({ origins }),
    ).candidateSummaries[0]?.provenance;

    expect(provenance?.origins).toEqual(origins);
    expect(provenance).toMatchObject({
      appearedInExactSearch: true,
      appearedInRadicalSearch: true,
      appearedInCandidateCoreSearch: true,
    });
  });

  it('retorna interpretação válida e estatísticas zeradas sem candidatos', () => {
    const interpretation = interpretTrademarkAnalysis(buildAnalysis());

    expect(interpretation.candidateSummaries).toEqual([]);
    expect(interpretation.technicalStatistics).toEqual({
      candidateCount: 0,
      exactMatchCount: 0,
      normalizedExactMatchCount: 0,
      averageSimilarityScore: 0,
      highestSimilarityScore: 0,
      totalClassCount: 0,
      candidatesWithMultipleClasses: 0,
    });
  });

  it('calcula estatísticas técnicas determinísticas', () => {
    const interpretation = interpretTrademarkAnalysis(
      buildAnalysis(
        {
          score: 100,
          metrics: exactMetrics(),
          detail: { classes: [niceClass(), nationalClass()] },
        },
        {
          score: 80,
          metrics: exactMetrics({
            exactMatch: false,
            normalizedExactMatch: false,
          }),
          detail: { classes: [niceClass({ code: '42' })] },
        },
      ),
    );

    expect(interpretation.technicalStatistics).toEqual({
      candidateCount: 2,
      exactMatchCount: 1,
      normalizedExactMatchCount: 1,
      averageSimilarityScore: 90,
      highestSimilarityScore: 100,
      totalClassCount: 3,
      candidatesWithMultipleClasses: 1,
    });
  });

  it('preserva a ordem original do ranking', () => {
    const interpretation = interpretTrademarkAnalysis(
      buildAnalysis(
        { processNumber: '900000003', score: 95 },
        { processNumber: '900000001', score: 90 },
        { processNumber: '900000002', score: 85 },
      ),
    );

    expect(
      interpretation.candidateSummaries.map(
        ({ facts }) => facts.processNumber,
      ),
    ).toEqual(['900000003', '900000001', '900000002']);
  });

  it('preserva processNumber do detalhe', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ processNumber: '912345678' }),
    ).candidateSummaries[0];

    expect(candidate?.facts.processNumber).toBe('912345678');
  });

  it('não recalcula nem renomeia o score nominativo', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ score: 73.42 }),
    ).candidateSummaries[0];

    expect(candidate?.nominativeSimilarity.similarityScore).toBe(73.42);
    expect(candidate).not.toHaveProperty('riskScore');
    expect(candidate).not.toHaveProperty('legalScore');
    expect(candidate).not.toHaveProperty('conflictScore');
  });

  it('não realiza chamada externa', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      interpretTrademarkAnalysis(buildAnalysis({}));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejeita quantidades divergentes entre seleção e enriquecimento', () => {
    const analysis = buildAnalysis({});
    analysis.enrichedCandidates = [];

    expect(() => interpretTrademarkAnalysis(analysis)).toThrowError(
      expect.objectContaining({ code: 'INCONSISTENT_CANDIDATES' }),
    );
  });

  it('rejeita processNumber divergente no detalhe', () => {
    const analysis = buildAnalysis({});
    const enriched = analysis.enrichedCandidates[0];
    if (!enriched) {
      throw new Error('Fixture sem candidato enriquecido.');
    }
    enriched.detail = { ...enriched.detail, processNumber: '999999999' };

    expect(() => interpretTrademarkAnalysis(analysis)).toThrowError(
      expect.objectContaining({ code: 'INCONSISTENT_CANDIDATES' }),
    );
  });

  it('rejeita rank divergente entre seleção e enriquecimento', () => {
    const analysis = buildAnalysis({});
    const enriched = analysis.enrichedCandidates[0];
    if (!enriched) {
      throw new Error('Fixture sem candidato enriquecido.');
    }
    enriched.rank = 2;

    expect(() => interpretTrademarkAnalysis(analysis)).toThrowError(
      expect.objectContaining({ code: 'INCONSISTENT_CANDIDATES' }),
    );
  });

  it('rejeita matchedOrigin ausente das origins preservadas', () => {
    const analysis = buildAnalysis({ origins: [exactOrigin] });
    const enriched = analysis.enrichedCandidates[0];
    if (!enriched) {
      throw new Error('Fixture sem candidato enriquecido.');
    }
    enriched.matchedOrigin = radicalOrigin;

    expect(() => interpretTrademarkAnalysis(analysis)).toThrowError(
      expect.objectContaining({ code: 'INCONSISTENT_CANDIDATES' }),
    );
  });

  it('preserva a referência do detalhe original', () => {
    const analysis = buildAnalysis({});
    const detail = analysis.enrichedCandidates[0]?.detail;
    const candidate = interpretTrademarkAnalysis(analysis).candidateSummaries[0];

    expect(candidate?.sourceDetail).toBe(detail);
  });

  it('preserva status somente como texto factual bruto', () => {
    const candidate = interpretTrademarkAnalysis(
      buildAnalysis({ detail: { status: 'Texto livre observado' } }),
    ).candidateSummaries[0];

    expect(candidate?.facts.statusRaw).toBe('Texto livre observado');
    expect(candidate?.facts).not.toHaveProperty('statusCategory');
  });

  it('produz resultado determinístico para a mesma análise', () => {
    const analysis = buildAnalysis(
      { processNumber: '900000001' },
      { processNumber: '900000002', score: 75 },
    );

    expect(interpretTrademarkAnalysis(analysis)).toEqual(
      interpretTrademarkAnalysis(analysis),
    );
  });

  it('rejeita análise sem estrutura obrigatória', () => {
    expect(() =>
      interpretTrademarkAnalysis({} as TrademarkAnalysis),
    ).toThrowError(TechnicalInterpretationError);
  });
});
