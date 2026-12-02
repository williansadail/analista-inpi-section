import type {
  TrademarkSearchQuery,
  TrademarkSearchResponse,
  TrademarkSearchResult,
} from '../inpi/types/trademark-search.types.js';
import type {
  SearchQueryReason,
  TrademarkSearchPlan,
  TrademarkSearchPlanQuery,
} from '../search-strategy/trademark-search-plan.types.js';

export interface InpiSearchClient {
  searchTrademark(
    query: TrademarkSearchQuery,
  ): Promise<TrademarkSearchResponse>;
}

export type InpiClientFactory = () => InpiSearchClient;

export interface TrademarkSearchExecutionOptions {
  createClient: InpiClientFactory;
}

export interface TrademarkResultOrigin {
  term: string;
  mode: TrademarkSearchPlanQuery['mode'];
  reason: SearchQueryReason;
}

export interface TrademarkQueryExecution {
  query: TrademarkSearchPlanQuery;
  totalResults: number;
  totalPages: number;
  results: TrademarkSearchResult[];
}

export interface ExecutedTrademarkResult extends TrademarkSearchResult {
  origins: TrademarkResultOrigin[];
}

export interface TrademarkSearchExecutionStatistics {
  totalQueries: number;
  totalOccurrences: number;
  totalUniqueResults: number;
}

export interface TrademarkSearchExecution {
  plan: TrademarkSearchPlan;
  queries: TrademarkQueryExecution[];
  uniqueResults: ExecutedTrademarkResult[];
  statistics: TrademarkSearchExecutionStatistics;
}
