import { describe, expect, it, vi } from 'vitest';

import {
  analyzeTrademark,
  TrademarkAnalysisError,
  type CandidateEnrichmentClient,
  type EnrichedTrademarkCandidate,
  type ExecutedTrademarkResult,
  type InpiSearchClient,
  type RankedTrademarkResult,
  type SelectedTrademarkCandidate,
  type TrademarkAnalysisOperations,
  type TrademarkProcessDetail,
  type TrademarkRanking,
  type TrademarkResultOrigin,
  type TrademarkSearchExecution,
  type TrademarkSearchPlan,
  type TrademarkSearchQuery,
  type TrademarkSearchResponse,
  type TrademarkSearchResult,
} from '../../../src/index.js';

const exactOrigin: TrademarkResultOrigin = {
  term: 'ALPHA',
  mode: 'exact',
  reason: 'full-mark-exact',
};
const radicalOrigin: TrademarkResultOrigin = {
  term: 'ALPHA',
  mode: 'radical',
  reason: 'full-mark-radical',
};

const searchResult = (
  processNumber: string,
  mark = 'ALPHA',
): TrademarkSearchResult => ({
  processNumber,
  priority: '01/01/2020',
  mark,
  status: 'Em exame',
  holder: 'TITULAR EXEMPLO',
  class: '09',
});

const executedResult = (
  processNumber: string,
  mark = 'ALPHA',
  origins: TrademarkResultOrigin[] = [exactOrigin, radicalOrigin],
): ExecutedTrademarkResult => ({
  ...searchResult(processNumber, mark),
  origins,
});

const processDetail = (
  processNumber: string,
  mark = 'ALPHA',
): TrademarkProcessDetail => ({
  processNumber,
  mark,
  status: 'Em exame',
  presentation: 'Nominativa',
  nature: 'Produto e/ou serviço',
  holder: 'TITULAR EXEMPLO',
  filingDate: '01/01/2020',
  classes: [],
  petitions: [],
  publications: [],
});

const response = (
  query: TrademarkSearchQuery,
  results: TrademarkSearchResult[],
): TrademarkSearchResponse => ({
  query,
  totalResults: results.length,
  totalPages: results.length === 0 ? 0 : 1,
  results,
});

const realOperationDependencies = (
  results: TrademarkSearchResult[],
) => {
  const searchTrademark = vi.fn(async (query: TrademarkSearchQuery) =>
    response(query, results),
  );
  const createSearchClient = vi.fn((): InpiSearchClient => ({
    searchTrademark,
  }));
  const enrichmentSearches: TrademarkSearchQuery[] = [];
  const detailInputs: TrademarkSearchResult[] = [];
  const createEnrichmentClient = vi.fn((): CandidateEnrichmentClient => ({
    searchTrademark: async (query) => {
      enrichmentSearches.push(query);
      return response(query, results);
    },
    getTrademarkProcess: async (result) => {
      detailInputs.push(result);
      return processDetail(result.processNumber, result.mark);
    },
  }));

  return {
    dependencies: { createSearchClient, createEnrichmentClient },
    createSearchClient,
    createEnrichmentClient,
    searchTrademark,
    enrichmentSearches,
    detailInputs,
  };
};

const rankedResult = (
  result: ExecutedTrademarkResult,
  score = 100,
): RankedTrademarkResult => ({
  result,
  score,
  metrics: {
    exactMatch: true,
    normalizedExactMatch: true,
    containment: 1,
    editSimilarity: 1,
    jaroWinkler: 1,
    tokenSimilarity: 1,
  },
});

const pipelineFixtures = () => {
  const plan: TrademarkSearchPlan = {
    originalMark: 'ALPHA',
    normalizedMark: 'ALPHA',
    queries: [exactOrigin],
  };
  const result = executedResult('900000001', 'ALPHA', [exactOrigin]);
  const execution: TrademarkSearchExecution = {
    plan,
    queries: [
      {
        query: exactOrigin,
        totalResults: 1,
        totalPages: 1,
        results: [result],
      },
    ],
    uniqueResults: [result],
    statistics: {
      totalQueries: 1,
      totalOccurrences: 1,
      totalUniqueResults: 1,
    },
  };
  const ranked = rankedResult(result);
  const ranking: TrademarkRanking = {
    targetMark: 'ALPHA',
    normalizedTargetMark: 'ALPHA',
    results: [ranked],
  };
  const selected: SelectedTrademarkCandidate[] = [
    { rank: 1, rankedResult: ranked },
  ];
  const enriched: EnrichedTrademarkCandidate[] = [
    {
      rank: 1,
      rankedResult: ranked,
      detail: processDetail(result.processNumber),
      matchedOrigin: exactOrigin,
    },
  ];
  const operations = {
    createSearchPlan: vi.fn(() => plan),
    executeSearchPlan: vi.fn(async () => execution),
    rankResults: vi.fn(() => ranking),
    selectCandidates: vi.fn(() => selected),
    enrichCandidates: vi.fn(async () => enriched),
  } satisfies TrademarkAnalysisOperations;
  const createSearchClient = vi.fn((): InpiSearchClient => ({
    searchTrademark: async (query) => response(query, []),
  }));
  const createEnrichmentClient = vi.fn((): CandidateEnrichmentClient => ({
    searchTrademark: async (query) => response(query, []),
    getTrademarkProcess: async (item) => processDetail(item.processNumber),
  }));

  return {
    plan,
    execution,
    ranking,
    selected,
    enriched,
    operations,
    createSearchClient,
    createEnrichmentClient,
  };
};

describe('analyzeTrademark', () => {
  it('coordena o fluxo completo usando as implementações reais e clientes fake', async () => {
    const first = searchResult('900000001', 'ALPHA');
    const second = searchResult('900000002', 'ALPHA TECH');
    const fake = realOperationDependencies([first, second]);

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      fake.dependencies,
    );

    expect(analysis.plan.queries).toHaveLength(2);
    expect(analysis.execution.uniqueResults).toHaveLength(2);
    expect(analysis.ranking.results).toHaveLength(2);
    expect(analysis.selectedCandidates).toHaveLength(1);
    expect(analysis.enrichedCandidates).toHaveLength(1);
    expect(analysis.enrichedCandidates[0]?.detail.processNumber).toBe(
      '900000001',
    );
    expect(fake.createSearchClient).toHaveBeenCalledTimes(1);
    expect(fake.searchTrademark).toHaveBeenCalledTimes(2);
    expect(fake.createEnrichmentClient).toHaveBeenCalledTimes(1);
    expect(fake.enrichmentSearches).toEqual([
      { mark: 'ALPHA', mode: 'exact' },
    ]);
    expect(fake.detailInputs[0]).toBeDefined();
  });

  it('rejeita marca inválida pela estratégia antes de criar cliente', async () => {
    const fake = realOperationDependencies([]);

    await expect(
      analyzeTrademark(
        { mark: '   ', enrichmentLimit: 1 },
        fake.dependencies,
      ),
    ).rejects.toMatchObject({ name: 'SearchStrategyError', code: 'INVALID_MARK' });
    expect(fake.createSearchClient).not.toHaveBeenCalled();
    expect(fake.createEnrichmentClient).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'rejeita enrichmentLimit inválido: %s',
    async (enrichmentLimit) => {
      const fixtures = pipelineFixtures();

      await expect(
        analyzeTrademark(
          { mark: 'ALPHA', enrichmentLimit },
          {
            createSearchClient: fixtures.createSearchClient,
            createEnrichmentClient: fixtures.createEnrichmentClient,
            operations: fixtures.operations,
          },
        ),
      ).rejects.toBeInstanceOf(TrademarkAnalysisError);
      expect(fixtures.operations.createSearchPlan).not.toHaveBeenCalled();
    },
  );

  it('aplica enrichmentLimit igual a 1', async () => {
    const fake = realOperationDependencies([
      searchResult('900000001', 'ALPHA'),
      searchResult('900000002', 'ALPHA TECH'),
    ]);

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      fake.dependencies,
    );

    expect(analysis.selectedCandidates).toHaveLength(1);
    expect(analysis.enrichedCandidates).toHaveLength(1);
    expect(fake.createEnrichmentClient).toHaveBeenCalledTimes(1);
  });

  it('seleciona apenas os disponíveis quando o limite supera o ranking', async () => {
    const fake = realOperationDependencies([
      searchResult('900000001', 'ALPHA'),
      searchResult('900000002', 'ALPHA TECH'),
    ]);

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 10 },
      fake.dependencies,
    );

    expect(analysis.selectedCandidates).toHaveLength(2);
    expect(analysis.enrichedCandidates).toHaveLength(2);
    expect(fake.createEnrichmentClient).toHaveBeenCalledTimes(2);
  });

  it('retorna ranking, seleção e enriquecimento vazios sem resultados', async () => {
    const fake = realOperationDependencies([]);

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 5 },
      fake.dependencies,
    );

    expect(analysis.execution.uniqueResults).toEqual([]);
    expect(analysis.ranking.results).toEqual([]);
    expect(analysis.selectedCandidates).toEqual([]);
    expect(analysis.enrichedCandidates).toEqual([]);
    expect(analysis.statistics).toEqual({
      plannedQueries: 2,
      totalOccurrences: 0,
      uniqueResults: 0,
      rankedResults: 0,
      selectedCandidates: 0,
      enrichedCandidates: 0,
    });
  });

  it('não chama enriquecimento nem cria seu cliente quando a seleção está vazia', async () => {
    const fixtures = pipelineFixtures();
    const emptySelection = vi.fn((): SelectedTrademarkCandidate[] => []);
    const enrichCandidates = vi.fn();

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 5 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: {
          ...fixtures.operations,
          selectCandidates: emptySelection,
          enrichCandidates,
        },
      },
    );

    expect(analysis.enrichedCandidates).toEqual([]);
    expect(enrichCandidates).not.toHaveBeenCalled();
    expect(fixtures.createEnrichmentClient).not.toHaveBeenCalled();
  });

  it('preserva as referências produzidas por todas as etapas', async () => {
    const fixtures = pipelineFixtures();

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: fixtures.operations,
      },
    );

    expect(analysis.plan).toBe(fixtures.plan);
    expect(analysis.execution).toBe(fixtures.execution);
    expect(analysis.ranking).toBe(fixtures.ranking);
    expect(analysis.selectedCandidates).toBe(fixtures.selected);
    expect(analysis.enrichedCandidates).toBe(fixtures.enriched);
    expect(fixtures.operations.executeSearchPlan).toHaveBeenCalledWith(
      fixtures.plan,
      { createClient: fixtures.createSearchClient },
    );
    expect(fixtures.operations.rankResults).toHaveBeenCalledWith({
      targetMark: 'ALPHA',
      results: fixtures.execution.uniqueResults,
    });
    expect(fixtures.operations.selectCandidates).toHaveBeenCalledWith({
      ranking: fixtures.ranking,
      limit: 1,
    });
    expect(fixtures.operations.enrichCandidates).toHaveBeenCalledWith({
      candidates: fixtures.selected,
      createClient: fixtures.createEnrichmentClient,
    });
  });

  it('calcula estatísticas determinísticas de todas as etapas', async () => {
    const fixtures = pipelineFixtures();

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: fixtures.operations,
      },
    );

    expect(analysis.statistics).toEqual({
      plannedQueries: 1,
      totalOccurrences: 1,
      uniqueResults: 1,
      rankedResults: 1,
      selectedCandidates: 1,
      enrichedCandidates: 1,
    });
  });

  it('estima buscas de relocalização por origins distintas', async () => {
    const fixtures = pipelineFixtures();
    const origins = [exactOrigin, { ...exactOrigin }, radicalOrigin];
    const result = executedResult('900000001', 'ALPHA', origins);
    const ranked = rankedResult(result);
    const selected = [{ rank: 1, rankedResult: ranked }];
    const enriched = [
      {
        rank: 1,
        rankedResult: ranked,
        detail: processDetail(result.processNumber),
        matchedOrigin: exactOrigin,
      },
    ];

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: {
          ...fixtures.operations,
          selectCandidates: () => selected,
          enrichCandidates: async () => enriched,
        },
      },
    );

    expect(analysis.logicalBudget).toEqual({
      estimatedEnrichmentCandidates: 1,
      estimatedMaximumRelocationSearches: 2,
      estimatedDetailRequests: 1,
    });
  });

  it('propaga erro do planejamento e não inicia execução', async () => {
    const fixtures = pipelineFixtures();
    const cause = new Error('planejamento indisponível');
    fixtures.operations.createSearchPlan.mockImplementation(() => {
      throw cause;
    });

    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {
          createSearchClient: fixtures.createSearchClient,
          createEnrichmentClient: fixtures.createEnrichmentClient,
          operations: fixtures.operations,
        },
      ),
    ).rejects.toBe(cause);
    expect(fixtures.operations.executeSearchPlan).not.toHaveBeenCalled();
  });

  it('propaga erro da execução e não inicia ranking', async () => {
    const fixtures = pipelineFixtures();
    const cause = new Error('execução indisponível');
    fixtures.operations.executeSearchPlan.mockRejectedValue(cause);

    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {
          createSearchClient: fixtures.createSearchClient,
          createEnrichmentClient: fixtures.createEnrichmentClient,
          operations: fixtures.operations,
        },
      ),
    ).rejects.toBe(cause);
    expect(fixtures.operations.rankResults).not.toHaveBeenCalled();
  });

  it('propaga erro do ranking e não inicia seleção', async () => {
    const fixtures = pipelineFixtures();
    const cause = new Error('ranking indisponível');
    fixtures.operations.rankResults.mockImplementation(() => {
      throw cause;
    });

    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {
          createSearchClient: fixtures.createSearchClient,
          createEnrichmentClient: fixtures.createEnrichmentClient,
          operations: fixtures.operations,
        },
      ),
    ).rejects.toBe(cause);
    expect(fixtures.operations.selectCandidates).not.toHaveBeenCalled();
  });

  it('propaga erro da seleção e não inicia enriquecimento', async () => {
    const fixtures = pipelineFixtures();
    const cause = new Error('seleção indisponível');
    fixtures.operations.selectCandidates.mockImplementation(() => {
      throw cause;
    });

    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {
          createSearchClient: fixtures.createSearchClient,
          createEnrichmentClient: fixtures.createEnrichmentClient,
          operations: fixtures.operations,
        },
      ),
    ).rejects.toBe(cause);
    expect(fixtures.operations.enrichCandidates).not.toHaveBeenCalled();
  });

  it('propaga erro do enriquecimento sem retornar pacote parcial', async () => {
    const fixtures = pipelineFixtures();
    const cause = new Error('enriquecimento indisponível');
    fixtures.operations.enrichCandidates.mockRejectedValue(cause);

    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {
          createSearchClient: fixtures.createSearchClient,
          createEnrichmentClient: fixtures.createEnrichmentClient,
          operations: fixtures.operations,
        },
      ),
    ).rejects.toBe(cause);
  });

  it('executa as etapas em sequência sem concorrência', async () => {
    const fixtures = pipelineFixtures();
    const events: string[] = [];
    fixtures.operations.createSearchPlan.mockImplementation(() => {
      events.push('plan');
      return fixtures.plan;
    });
    fixtures.operations.executeSearchPlan.mockImplementation(async () => {
      events.push('execution:start');
      await Promise.resolve();
      events.push('execution:end');
      return fixtures.execution;
    });
    fixtures.operations.rankResults.mockImplementation(() => {
      events.push('ranking');
      return fixtures.ranking;
    });
    fixtures.operations.selectCandidates.mockImplementation(() => {
      events.push('selection');
      return fixtures.selected;
    });
    fixtures.operations.enrichCandidates.mockImplementation(async () => {
      events.push('enrichment:start');
      await Promise.resolve();
      events.push('enrichment:end');
      return fixtures.enriched;
    });

    await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: fixtures.operations,
      },
    );

    expect(events).toEqual([
      'plan',
      'execution:start',
      'execution:end',
      'ranking',
      'selection',
      'enrichment:start',
      'enrichment:end',
    ]);
  });

  it('retorna somente o pacote técnico sem campos jurídicos ou probabilísticos', async () => {
    const fixtures = pipelineFixtures();

    const analysis = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      {
        createSearchClient: fixtures.createSearchClient,
        createEnrichmentClient: fixtures.createEnrichmentClient,
        operations: fixtures.operations,
      },
    );

    expect(Object.keys(analysis)).toEqual([
      'input',
      'plan',
      'execution',
      'ranking',
      'selectedCandidates',
      'enrichedCandidates',
      'statistics',
      'logicalBudget',
    ]);
    expect(analysis).not.toHaveProperty('riskScore');
    expect(analysis).not.toHaveProperty('legalRisk');
    expect(analysis).not.toHaveProperty('approvalProbability');
    expect(analysis).not.toHaveProperty('recommendation');
  });

  it('produz o mesmo resultado com o mesmo input e fakes determinísticos', async () => {
    const firstFake = realOperationDependencies([
      searchResult('900000001', 'ALPHA'),
    ]);
    const secondFake = realOperationDependencies([
      searchResult('900000001', 'ALPHA'),
    ]);

    const first = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      firstFake.dependencies,
    );
    const second = await analyzeTrademark(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      secondFake.dependencies,
    );

    expect(second).toEqual(first);
  });

  it('rejeita dependências sem as duas factories obrigatórias', async () => {
    await expect(
      analyzeTrademark(
        { mark: 'ALPHA', enrichmentLimit: 1 },
        {} as never,
      ),
    ).rejects.toMatchObject({
      name: 'TrademarkAnalysisError',
      code: 'INVALID_DEPENDENCIES',
    });
  });
});
