import type { TrademarkAnalysisPrompt } from '../analysis-prompt/analysis-prompt.types.js';
import type { RawTrademarkAnalysisResponse } from '../analysis-transport/analysis-transport.types.js';

export interface TrademarkAnalysisProvider {
  generate(
    prompt: TrademarkAnalysisPrompt,
  ): Promise<RawTrademarkAnalysisResponse>;
}

export type FakeTrademarkAnalysisProviderOptions =
  | { content: string; error?: never }
  | { error: Error; content?: never };

export type AnalysisProviderErrorCode =
  | 'INVALID_FAKE_CONFIGURATION'
  | 'INVALID_PROVIDER_CONFIGURATION'
  | 'PROVIDER_GENERATION_FAILED';
