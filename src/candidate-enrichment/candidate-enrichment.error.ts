export type CandidateEnrichmentErrorCode =
  | 'INVALID_RANKING'
  | 'INVALID_SELECTION_LIMIT'
  | 'INVALID_SELECTED_CANDIDATES'
  | 'CLIENT_CREATION_FAILED'
  | 'CLIENT_REUSE_NOT_SUPPORTED'
  | 'SEARCH_FAILED'
  | 'PROCESS_NOT_RELOCATED'
  | 'DETAIL_FAILED'
  | 'PROCESS_DETAIL_MISMATCH';

export class CandidateEnrichmentError extends Error {
  public readonly code: CandidateEnrichmentErrorCode;

  public constructor(
    code: CandidateEnrichmentErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'CandidateEnrichmentError';
    this.code = code;
  }
}
