import { enrichRankedCandidates } from '../candidate-enrichment/enrich-ranked-candidates.js';
import { selectRankedCandidates } from '../candidate-enrichment/select-ranked-candidates.js';
import { executeTrademarkSearchPlan } from '../search-execution/execute-trademark-search-plan.js';
import { createTrademarkSearchPlan } from '../search-strategy/create-trademark-search-plan.js';
import { rankTrademarkResults } from '../similarity-ranking/rank-trademark-results.js';
import { TrademarkAnalysisError } from './trademark-analysis.error.js';
import type {
  AnalyzeTrademarkInput,
  TrademarkAnalysis,
  TrademarkAnalysisDependencies,
  TrademarkAnalysisOperations,
} from './trademark-analysis.types.js';

const defaultOperations: TrademarkAnalysisOperations = {
  createSearchPlan: createTrademarkSearchPlan,
  executeSearchPlan: executeTrademarkSearchPlan,
  rankResults: rankTrademarkResults,
  selectCandidates: selectRankedCandidates,
  enrichCandidates: enrichRankedCandidates,
};

const originIdentity = (origin: {
  term: string;
  mode: string;
  reason: string;
}) => JSON.stringify([origin.term, origin.mode, origin.reason]);

const countDistinctOrigins = (
  candidates: TrademarkAnalysis['selectedCandidates'],
) =>
  candidates.reduce(
    (total, candidate) =>
      total +
      new Set(
        candidate.rankedResult.result.origins.map(originIdentity),
      ).size,
    0,
  );

const validateInput = (input: AnalyzeTrademarkInput) => {
  if (!input || typeof input !== 'object') {
    throw new TrademarkAnalysisError(
      'INVALID_INPUT',
      'Os dados da análise devem ser informados.',
    );
  }
  if (
    !Number.isInteger(input.enrichmentLimit) ||
    input.enrichmentLimit <= 0
  ) {
    throw new TrademarkAnalysisError(
      'INVALID_ENRICHMENT_LIMIT',
      'O limite de enriquecimento deve ser um número inteiro maior que zero.',
    );
  }
};

const validateDependencies = (dependencies: TrademarkAnalysisDependencies) => {
  if (
    !dependencies ||
    typeof dependencies.createSearchClient !== 'function' ||
    typeof dependencies.createEnrichmentClient !== 'function'
  ) {
    throw new TrademarkAnalysisError(
      'INVALID_DEPENDENCIES',
      'As factories dos clientes de busca e enriquecimento são obrigatórias.',
    );
  }
};

export const analyzeTrademark = async (
  input: AnalyzeTrademarkInput,
  dependencies: TrademarkAnalysisDependencies,
): Promise<TrademarkAnalysis> => {
  validateInput(input);
  validateDependencies(dependencies);

  const operations: TrademarkAnalysisOperations = {
    ...defaultOperations,
    ...dependencies.operations,
  };
  const plan = operations.createSearchPlan(input.mark);
  const execution = await operations.executeSearchPlan(plan, {
    createClient: dependencies.createSearchClient,
  });
  const ranking = operations.rankResults({
    targetMark: input.mark,
    results: execution.uniqueResults,
  });
  const selectedCandidates = operations.selectCandidates({
    ranking,
    limit: input.enrichmentLimit,
  });
  const enrichedCandidates =
    selectedCandidates.length === 0
      ? []
      : await operations.enrichCandidates({
          candidates: selectedCandidates,
          createClient: dependencies.createEnrichmentClient,
        });

  return {
    input: { ...input },
    plan,
    execution,
    ranking,
    selectedCandidates,
    enrichedCandidates,
    statistics: {
      plannedQueries: plan.queries.length,
      totalOccurrences: execution.statistics.totalOccurrences,
      uniqueResults: execution.statistics.totalUniqueResults,
      rankedResults: ranking.results.length,
      selectedCandidates: selectedCandidates.length,
      enrichedCandidates: enrichedCandidates.length,
    },
    logicalBudget: {
      estimatedEnrichmentCandidates: selectedCandidates.length,
      estimatedMaximumRelocationSearches:
        countDistinctOrigins(selectedCandidates),
      estimatedDetailRequests: selectedCandidates.length,
    },
  };
};
