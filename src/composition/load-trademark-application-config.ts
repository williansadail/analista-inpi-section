import {
  DEFAULT_OPENAI_MODEL,
  normalizeTrademarkApplicationConfig,
} from './composition-config.js';
import { TrademarkCompositionError } from './composition.error.js';
import type {
  TrademarkApplicationConfig,
  TrademarkApplicationEnvironment,
} from './composition.types.js';

export const loadTrademarkApplicationConfigFromEnv = (
  environment: TrademarkApplicationEnvironment = process.env,
): TrademarkApplicationConfig => {
  if (
    typeof environment !== 'object' ||
    environment === null ||
    Array.isArray(environment)
  ) {
    throw new TrademarkCompositionError(
      'INVALID_COMPOSITION_CONFIG',
      'O ambiente de configuração deve ser um objeto.',
    );
  }

  return normalizeTrademarkApplicationConfig({
    openAiApiKey: environment.OPENAI_API_KEY ?? '',
    openAiModel: environment.OPENAI_MODEL ?? DEFAULT_OPENAI_MODEL,
  });
};
