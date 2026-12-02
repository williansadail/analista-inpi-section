import { AnalysisProviderError } from '../analysis-provider.error.js';
import type { OpenAIAnalysisProviderErrorCode } from './openai-analysis-provider.types.js';

export class OpenAIAnalysisProviderError extends AnalysisProviderError {
  public readonly providerCode: OpenAIAnalysisProviderErrorCode;

  public constructor(
    providerCode: OpenAIAnalysisProviderErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(
      providerCode === 'OPENAI_INVALID_CONFIGURATION'
        ? 'INVALID_PROVIDER_CONFIGURATION'
        : 'PROVIDER_GENERATION_FAILED',
      message,
      cause,
    );
    this.name = 'OpenAIAnalysisProviderError';
    this.providerCode = providerCode;
  }
}
