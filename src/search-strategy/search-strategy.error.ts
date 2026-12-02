export type SearchStrategyErrorCode = 'INVALID_MARK';

export class SearchStrategyError extends Error {
  public readonly code: SearchStrategyErrorCode;

  public constructor(code: SearchStrategyErrorCode, message: string) {
    super(message);
    this.name = 'SearchStrategyError';
    this.code = code;
  }
}
