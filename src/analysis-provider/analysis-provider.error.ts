import type { AnalysisProviderErrorCode } from './analysis-provider.types.js';

export class AnalysisProviderError extends Error {
  public readonly code: AnalysisProviderErrorCode;

  public constructor(
    code: AnalysisProviderErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AnalysisProviderError';
    this.code = code;
  }
}
