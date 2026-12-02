export type SearchExecutionErrorCode =
  | 'EMPTY_PLAN'
  | 'INVALID_QUERY'
  | 'CLIENT_CREATION_FAILED'
  | 'QUERY_EXECUTION_FAILED'
  | 'INCONSISTENT_RESPONSE'
  | 'CONFLICTING_PROCESS_DATA';

export class SearchExecutionError extends Error {
  public readonly code: SearchExecutionErrorCode;

  public constructor(
    code: SearchExecutionErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SearchExecutionError';
    this.code = code;
  }
}
