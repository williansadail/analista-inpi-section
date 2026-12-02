export type TrademarkCompositionErrorCode =
  | 'INVALID_OPENAI_API_KEY'
  | 'INVALID_OPENAI_MODEL'
  | 'INVALID_COMPOSITION_CONFIG';

export class TrademarkCompositionError extends Error {
  public readonly code: TrademarkCompositionErrorCode;

  public constructor(code: TrademarkCompositionErrorCode, message: string) {
    super(message);
    this.name = 'TrademarkCompositionError';
    this.code = code;
  }
}
