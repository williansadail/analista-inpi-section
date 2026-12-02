import type {
  AnalysisOutputValidationErrorCode,
  AnalysisOutputValidationIssue,
} from './analysis-output.types.js';

export class AnalysisOutputValidationError extends Error {
  public readonly code: AnalysisOutputValidationErrorCode;
  public readonly path: string;
  public readonly expected?: string;
  public readonly received?: string;

  public constructor(issue: AnalysisOutputValidationIssue) {
    super(issue.message);
    this.name = 'AnalysisOutputValidationError';
    this.code = issue.code;
    this.path = issue.path;
    if (issue.expected !== undefined) {
      this.expected = issue.expected;
    }
    if (issue.received !== undefined) {
      this.received = issue.received;
    }
  }
}
