export type TechnicalInterpretationErrorCode =
  | 'INVALID_ANALYSIS'
  | 'INCONSISTENT_CANDIDATES';

export class TechnicalInterpretationError extends Error {
  public readonly code: TechnicalInterpretationErrorCode;

  public constructor(
    code: TechnicalInterpretationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TechnicalInterpretationError';
    this.code = code;
  }
}
