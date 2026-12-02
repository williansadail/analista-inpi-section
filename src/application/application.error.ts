export type TrademarkApplicationErrorCode =
  | 'INVALID_MARK'
  | 'INVALID_BUSINESS_DESCRIPTION'
  | 'INVALID_ENRICHMENT_LIMIT'
  | 'INVALID_DEPENDENCIES';

export class TrademarkApplicationError extends Error {
  public readonly code: TrademarkApplicationErrorCode;

  public constructor(code: TrademarkApplicationErrorCode, message: string) {
    super(message);
    this.name = 'TrademarkApplicationError';
    this.code = code;
  }
}
