import { analyzeTrademarkApplication } from '../application/analyze-trademark-application.js';
import type {
  AnalyzeTrademarkApplicationDependencies,
  AnalyzeTrademarkApplicationInput,
  TrademarkApplicationResult,
} from '../application/application.types.js';
import { OpenAITrademarkAnalysisProvider } from '../analysis-provider/openai/openai-analysis-provider.js';
import type { TrademarkAnalysisProvider } from '../analysis-provider/analysis-provider.types.js';
import type { CandidateEnrichmentClient } from '../candidate-enrichment/candidate-enrichment.types.js';
import { InpiHttpClient } from '../inpi/http/inpi-http.client.js';
import type { InpiSearchClient } from '../search-execution/trademark-search-execution.types.js';
import { normalizeTrademarkApplicationConfig } from './composition-config.js';
import { TrademarkCompositionError } from './composition.error.js';
import type {
  TrademarkAnalysisApplication,
  TrademarkApplicationConfig,
} from './composition.types.js';

type ConcreteInpiClient = InpiSearchClient & CandidateEnrichmentClient;

export interface TrademarkCompositionFactories {
  createInpiClient(): ConcreteInpiClient;
  createProvider(config: TrademarkApplicationConfig): TrademarkAnalysisProvider;
  executeApplication(
    input: AnalyzeTrademarkApplicationInput,
    dependencies: AnalyzeTrademarkApplicationDependencies,
  ): Promise<TrademarkApplicationResult>;
}

/** @internal Test seam. Not exported by the public composition barrel. */
export const defaultTrademarkCompositionFactories: TrademarkCompositionFactories = {
  createInpiClient: () => new InpiHttpClient(),
  createProvider: ({ openAiApiKey, openAiModel }) =>
    new OpenAITrademarkAnalysisProvider({
      apiKey: openAiApiKey,
      model: openAiModel,
    }),
  executeApplication: analyzeTrademarkApplication,
};

const validateFactories = (factories: TrademarkCompositionFactories) => {
  if (
    !factories ||
    typeof factories !== 'object' ||
    typeof factories.createInpiClient !== 'function' ||
    typeof factories.createProvider !== 'function' ||
    typeof factories.executeApplication !== 'function'
  ) {
    throw new TrademarkCompositionError(
      'INVALID_COMPOSITION_CONFIG',
      'As factories internas do composition root são inválidas.',
    );
  }
};

/** @internal Test seam. Not exported by the public composition barrel. */
export const createTrademarkAnalysisApplicationWithFactories = (
  config: TrademarkApplicationConfig,
  factories: TrademarkCompositionFactories,
): TrademarkAnalysisApplication => {
  const normalizedConfig = normalizeTrademarkApplicationConfig(config);
  validateFactories(factories);

  const provider = factories.createProvider(normalizedConfig);
  const dependencies: AnalyzeTrademarkApplicationDependencies = {
    analysis: {
      createSearchClient: factories.createInpiClient,
      createEnrichmentClient: factories.createInpiClient,
    },
    provider,
  };

  return Object.freeze({
    analyze: (input: AnalyzeTrademarkApplicationInput) =>
      factories.executeApplication(input, dependencies),
  });
};

export const createTrademarkAnalysisApplication = (
  config: TrademarkApplicationConfig,
): TrademarkAnalysisApplication =>
  createTrademarkAnalysisApplicationWithFactories(
    config,
    defaultTrademarkCompositionFactories,
  );
