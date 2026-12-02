export type InpiHttpErrorCode =
  | 'SESSION_INITIALIZATION_FAILED'
  | 'UNEXPECTED_HTTP_STATUS'
  | 'UNEXPECTED_CONTENT_TYPE'
  | 'EMPTY_RESPONSE'
  | 'UNSUPPORTED_CHARSET'
  | 'INVALID_SESSION'
  | 'UNSUPPORTED_SEARCH_MODE'
  | 'INVALID_QUERY'
  | 'CONCURRENT_OPERATION_NOT_SUPPORTED'
  | 'NETWORK_ERROR'
  | 'PAGINATION_PAGE_MISMATCH'
  | 'PAGINATION_METADATA_MISMATCH'
  | 'DUPLICATE_PROCESS_NUMBER'
  | 'RESULT_COUNT_MISMATCH'
  | 'STALE_SEARCH_RESULT'
  | 'UNKNOWN_SEARCH_RESULT'
  | 'PROCESS_DETAIL_MISMATCH'
  | 'INVALID_PROCESS_DETAIL';

interface InpiHttpErrorOptions {
  status?: number;
  cause?: unknown;
}

export class InpiHttpError extends Error {
  public readonly code: InpiHttpErrorCode;
  public readonly status: number | undefined;

  public constructor(
    code: InpiHttpErrorCode,
    message: string,
    options: InpiHttpErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'InpiHttpError';
    this.code = code;
    this.status = options.status;
  }
}
