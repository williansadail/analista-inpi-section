import { SimilarityRankingError } from './similarity-ranking.error.js';
import { calculateTrademarkSimilarityMetrics } from './similarity-metrics.js';
import { normalizeTrademarkName } from './normalize-trademark-name.js';
import type {
  RankedTrademarkResult,
  RankTrademarkResultsInput,
  TrademarkRanking,
  TrademarkSimilarityMetrics,
} from './similarity-ranking.types.js';

const SCORE_WEIGHTS = {
  jaroWinkler: 45,
  editSimilarity: 35,
  tokenSimilarity: 10,
  containment: 10,
} as const;

const calculateScore = (metrics: TrademarkSimilarityMetrics) => {
  if (metrics.exactMatch) {
    return 100;
  }
  if (metrics.normalizedExactMatch) {
    return 98;
  }

  const composite =
    metrics.jaroWinkler * SCORE_WEIGHTS.jaroWinkler +
    metrics.editSimilarity * SCORE_WEIGHTS.editSimilarity +
    metrics.tokenSimilarity * SCORE_WEIGHTS.tokenSimilarity +
    metrics.containment * SCORE_WEIGHTS.containment;
  return Math.min(97, Number(composite.toFixed(2)));
};

export const rankTrademarkResults = ({
  targetMark,
  results,
}: RankTrademarkResultsInput): TrademarkRanking => {
  if (!Array.isArray(results)) {
    throw new SimilarityRankingError(
      'INVALID_RESULTS',
      'Os resultados consolidados devem ser informados como uma lista.',
    );
  }

  const normalizedTarget = normalizeTrademarkName(targetMark);
  const processNumbers = new Set<string>();
  const rankedWithOrder = results.map((result, originalIndex) => {
    if (
      typeof result.processNumber !== 'string' ||
      !result.processNumber.trim() ||
      typeof result.mark !== 'string'
    ) {
      throw new SimilarityRankingError(
        'INVALID_RESULTS',
        `O resultado ${originalIndex + 1} não possui processo e marca válidos.`,
      );
    }
    if (processNumbers.has(result.processNumber)) {
      throw new SimilarityRankingError(
        'DUPLICATE_PROCESS_NUMBER',
        `O processo ${result.processNumber} aparece mais de uma vez nos resultados consolidados.`,
      );
    }
    processNumbers.add(result.processNumber);

    const normalizedCandidate = normalizeTrademarkName(result.mark);
    const metrics = calculateTrademarkSimilarityMetrics(
      normalizedTarget,
      normalizedCandidate,
    );
    const ranked: RankedTrademarkResult = {
      result,
      score: calculateScore(metrics),
      metrics,
    };
    return { ranked, originalIndex };
  });

  rankedWithOrder.sort((left, right) =>
    right.ranked.score - left.ranked.score ||
    Number(right.ranked.metrics.normalizedExactMatch) -
      Number(left.ranked.metrics.normalizedExactMatch) ||
    right.ranked.metrics.jaroWinkler - left.ranked.metrics.jaroWinkler ||
    right.ranked.metrics.editSimilarity - left.ranked.metrics.editSimilarity ||
    left.originalIndex - right.originalIndex,
  );

  return {
    targetMark,
    normalizedTargetMark: normalizedTarget.comparable,
    results: rankedWithOrder.map(({ ranked }) => ranked),
  };
};
