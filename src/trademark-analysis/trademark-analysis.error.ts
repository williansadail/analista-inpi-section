export type TrademarkAnalysisErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_ENRICHMENT_LIMIT'
  | 'INVALID_DEPENDENCIES';

export class TrademarkAnalysisError extends Error {
  public readonly code: TrademarkAnalysisErrorCode;

  public constructor(code: TrademarkAnalysisErrorCode, message: string) {
    super(message);
    this.name = 'TrademarkAnalysisError';
    this.code = code;
  }
}
