import type { ExecutedTrademarkResult } from '../search-execution/trademark-search-execution.types.js';

export interface NormalizedTrademarkName {
  conservative: string;
  comparableWithAccents: string;
  comparable: string;
  compact: string;
  tokens: string[];
}

export interface TrademarkSimilarityMetrics {
  exactMatch: boolean;
  normalizedExactMatch: boolean;
  containment: number;
  editSimilarity: number;
  jaroWinkler: number;
  tokenSimilarity: number;
}

export interface RankedTrademarkResult {
  result: ExecutedTrademarkResult;
  score: number;
  metrics: TrademarkSimilarityMetrics;
}

export interface TrademarkRanking {
  targetMark: string;
  normalizedTargetMark: string;
  results: RankedTrademarkResult[];
}

export interface RankTrademarkResultsInput {
  targetMark: string;
  results: ExecutedTrademarkResult[];
}
