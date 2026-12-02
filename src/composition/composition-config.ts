import { TrademarkCompositionError } from './composition.error.js';
import type { TrademarkApplicationConfig } from './composition.types.js';

export const DEFAULT_OPENAI_MODEL = 'gpt-5.6-terra';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const normalizeTrademarkApplicationConfig = (
  config: TrademarkApplicationConfig,
): TrademarkApplicationConfig => {
  if (!isRecord(config)) {
    throw new TrademarkCompositionError(
      'INVALID_COMPOSITION_CONFIG',
      'A configuração da aplicação deve ser informada.',
    );
  }

  const allowedKeys = new Set(['openAiApiKey', 'openAiModel']);
  if (Object.keys(config).some((key) => !allowedKeys.has(key))) {
    throw new TrademarkCompositionError(
      'INVALID_COMPOSITION_CONFIG',
      'A configuração da aplicação contém campos desconhecidos.',
    );
  }

  if (
    typeof config.openAiApiKey !== 'string' ||
    config.openAiApiKey.trim().length === 0
  ) {
    throw new TrademarkCompositionError(
      'INVALID_OPENAI_API_KEY',
      'A chave da OpenAI deve ser informada e não pode estar vazia.',
    );
  }

  if (
    typeof config.openAiModel !== 'string' ||
    config.openAiModel.trim().length === 0
  ) {
    throw new TrademarkCompositionError(
      'INVALID_OPENAI_MODEL',
      'O modelo da OpenAI deve ser informado e não pode estar vazio.',
    );
  }

  return {
    openAiApiKey: config.openAiApiKey.trim(),
    openAiModel: config.openAiModel.trim(),
  };
};
