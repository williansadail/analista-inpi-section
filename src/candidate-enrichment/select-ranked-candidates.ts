import { CandidateEnrichmentError } from './candidate-enrichment.error.js';
import type {
  SelectedTrademarkCandidate,
  SelectRankedCandidatesInput,
} from './candidate-enrichment.types.js';

export const selectRankedCandidates = ({
  ranking,
  limit,
}: SelectRankedCandidatesInput): SelectedTrademarkCandidate[] => {
  if (!ranking || !Array.isArray(ranking.results)) {
    throw new CandidateEnrichmentError(
      'INVALID_RANKING',
      'O ranking deve conter uma lista de resultados.',
    );
  }
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new CandidateEnrichmentError(
      'INVALID_SELECTION_LIMIT',
      'O limite de candidatos deve ser um número inteiro maior que zero.',
    );
  }

  return ranking.results.slice(0, limit).map((rankedResult, index) => ({
    rank: index + 1,
    rankedResult,
  }));
};
