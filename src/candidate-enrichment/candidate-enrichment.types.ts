import type { TrademarkProcessDetail } from '../inpi/types/trademark-process.types.js';
import type {
  TrademarkSearchQuery,
  TrademarkSearchResponse,
  TrademarkSearchResult,
} from '../inpi/types/trademark-search.types.js';
import type { TrademarkResultOrigin } from '../search-execution/trademark-search-execution.types.js';
import type {
  RankedTrademarkResult,
  TrademarkRanking,
} from '../similarity-ranking/similarity-ranking.types.js';

export interface CandidateEnrichmentClient {
  searchTrademark(
    query: TrademarkSearchQuery,
  ): Promise<TrademarkSearchResponse>;
  getTrademarkProcess(
    result: TrademarkSearchResult,
  ): Promise<TrademarkProcessDetail>;
}

export type CandidateEnrichmentClientFactory = () => CandidateEnrichmentClient;

export interface SelectRankedCandidatesInput {
  ranking: TrademarkRanking;
  limit: number;
}

export interface SelectedTrademarkCandidate {
  rank: number;
  rankedResult: RankedTrademarkResult;
}

export interface EnrichRankedCandidatesInput {
  candidates: readonly SelectedTrademarkCandidate[];
  createClient: CandidateEnrichmentClientFactory;
}

export interface EnrichedTrademarkCandidate {
  rank: number;
  rankedResult: RankedTrademarkResult;
  detail: TrademarkProcessDetail;
  matchedOrigin: TrademarkResultOrigin;
}
