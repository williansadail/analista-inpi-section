import type {
  CandidateEnrichmentClientFactory,
  EnrichedTrademarkCandidate,
  EnrichRankedCandidatesInput,
  SelectedTrademarkCandidate,
  SelectRankedCandidatesInput,
} from '../candidate-enrichment/candidate-enrichment.types.js';
import type {
  InpiClientFactory,
  TrademarkSearchExecution,
  TrademarkSearchExecutionOptions,
} from '../search-execution/trademark-search-execution.types.js';
import type { TrademarkSearchPlan } from '../search-strategy/trademark-search-plan.types.js';
import type {
  RankTrademarkResultsInput,
  TrademarkRanking,
} from '../similarity-ranking/similarity-ranking.types.js';

export interface AnalyzeTrademarkInput {
  mark: string;
  enrichmentLimit: number;
}

export interface TrademarkAnalysisOperations {
  createSearchPlan(mark: string): TrademarkSearchPlan;
  executeSearchPlan(
    plan: TrademarkSearchPlan,
    options: TrademarkSearchExecutionOptions,
  ): Promise<TrademarkSearchExecution>;
  rankResults(input: RankTrademarkResultsInput): TrademarkRanking;
  selectCandidates(
    input: SelectRankedCandidatesInput,
  ): SelectedTrademarkCandidate[];
  enrichCandidates(
    input: EnrichRankedCandidatesInput,
  ): Promise<EnrichedTrademarkCandidate[]>;
}

export interface TrademarkAnalysisDependencies {
  createSearchClient: InpiClientFactory;
  createEnrichmentClient: CandidateEnrichmentClientFactory;
  operations?: Partial<TrademarkAnalysisOperations>;
}

export interface TrademarkAnalysisStatistics {
  plannedQueries: number;
  totalOccurrences: number;
  uniqueResults: number;
  rankedResults: number;
  selectedCandidates: number;
  enrichedCandidates: number;
}

export interface TrademarkAnalysisLogicalBudget {
  estimatedEnrichmentCandidates: number;
  estimatedMaximumRelocationSearches: number;
  estimatedDetailRequests: number;
}

export interface TrademarkAnalysis {
  input: AnalyzeTrademarkInput;
  plan: TrademarkSearchPlan;
  execution: TrademarkSearchExecution;
  ranking: TrademarkRanking;
  selectedCandidates: SelectedTrademarkCandidate[];
  enrichedCandidates: EnrichedTrademarkCandidate[];
  statistics: TrademarkAnalysisStatistics;
  logicalBudget: TrademarkAnalysisLogicalBudget;
}
