import type {
  TrademarkAnalysisPrompt,
  TrademarkPreliminaryAnalysisOutput,
} from '../analysis-prompt/analysis-prompt.types.js';
import { parseAndValidateTrademarkAnalysisResponse } from '../analysis-transport/parse-analysis-response.js';
import type { TrademarkAnalysisProvider } from './analysis-provider.types.js';

export const executeTrademarkAnalysisProvider = async (
  provider: TrademarkAnalysisProvider,
  prompt: TrademarkAnalysisPrompt,
): Promise<TrademarkPreliminaryAnalysisOutput> => {
  const rawResponse = await provider.generate(prompt);
  return parseAndValidateTrademarkAnalysisResponse(prompt, rawResponse);
};
