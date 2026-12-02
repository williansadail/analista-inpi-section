export interface RawTrademarkAnalysisResponse {
  content: string;
}

export type AnalysisTransportErrorCode =
  | 'INVALID_RAW_RESPONSE'
  | 'EMPTY_RESPONSE'
  | 'INVALID_JSON';
