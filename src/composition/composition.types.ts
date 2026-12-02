import type {
  AnalyzeTrademarkApplicationInput,
  TrademarkApplicationResult,
} from '../application/application.types.js';

export interface TrademarkApplicationConfig {
  openAiApiKey: string;
  openAiModel: string;
}

export type TrademarkApplicationEnvironment = Readonly<
  Record<string, string | undefined>
>;

export interface TrademarkAnalysisApplication {
  analyze(
    input: AnalyzeTrademarkApplicationInput,
  ): Promise<TrademarkApplicationResult>;
}
