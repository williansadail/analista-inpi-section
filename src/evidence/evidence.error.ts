export type TrademarkEvidenceErrorCode =
  | 'INVALID_ANALYSIS'
  | 'INVALID_COLLECTED_AT'
  | 'DUPLICATE_PROCESS_NUMBER'
  | 'DETAIL_WITHOUT_SEARCH_RESULT';

export class TrademarkEvidenceError extends Error {
  public readonly code: TrademarkEvidenceErrorCode;

  public constructor(code: TrademarkEvidenceErrorCode, message: string) {
    super(message);
    this.name = 'TrademarkEvidenceError';
    this.code = code;
  }
}
