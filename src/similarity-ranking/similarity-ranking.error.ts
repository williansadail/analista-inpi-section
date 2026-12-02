export type SimilarityRankingErrorCode =
  | 'INVALID_TRADEMARK_NAME'
  | 'INVALID_RESULTS'
  | 'DUPLICATE_PROCESS_NUMBER';

export class SimilarityRankingError extends Error {
  public readonly code: SimilarityRankingErrorCode;

  public constructor(code: SimilarityRankingErrorCode, message: string) {
    super(message);
    this.name = 'SimilarityRankingError';
    this.code = code;
  }
}
