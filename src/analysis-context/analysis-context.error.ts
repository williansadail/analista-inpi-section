export type AnalysisContextErrorCode =
  | 'INVALID_INTERPRETATION'
  | 'INVALID_INPUT'
  | 'INVALID_LIMIT';

export class AnalysisContextError extends Error {
  public readonly code: AnalysisContextErrorCode;

  public constructor(code: AnalysisContextErrorCode, message: string) {
    super(message);
    this.name = 'AnalysisContextError';
    this.code = code;
  }
}
