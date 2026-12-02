export { normalizeTrademarkName } from './normalize-trademark-name.js';
export {
  calculateTrademarkSimilarityMetrics,
  containmentSimilarity,
  jaroWinklerSimilarity,
  levenshteinDistance,
  levenshteinSimilarity,
  tokenCoverageSimilarity,
  tokenSimilarity,
} from './similarity-metrics.js';
export { rankTrademarkResults } from './rank-trademark-results.js';
export { SimilarityRankingError } from './similarity-ranking.error.js';
export type { SimilarityRankingErrorCode } from './similarity-ranking.error.js';
export type {
  NormalizedTrademarkName,
  RankedTrademarkResult,
  RankTrademarkResultsInput,
  TrademarkRanking,
  TrademarkSimilarityMetrics,
} from './similarity-ranking.types.js';
