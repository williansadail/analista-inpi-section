export type AnalysisPromptErrorCode =
  | 'INVALID_CONTEXT'
  | 'UNSUPPORTED_CONTEXT_SCHEMA';

export class AnalysisPromptError extends Error {
  public readonly code: AnalysisPromptErrorCode;

  public constructor(code: AnalysisPromptErrorCode, message: string) {
    super(message);
    this.name = 'AnalysisPromptError';
    this.code = code;
  }
}
