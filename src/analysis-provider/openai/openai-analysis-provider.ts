import OpenAI from 'openai';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';

import type { TrademarkAnalysisPrompt } from '../../analysis-prompt/analysis-prompt.types.js';
import type { RawTrademarkAnalysisResponse } from '../../analysis-transport/analysis-transport.types.js';
import type { TrademarkAnalysisProvider } from '../analysis-provider.types.js';
import { OpenAIAnalysisProviderError } from './openai-analysis-provider.error.js';
import type {
  OpenAIResponsesClient,
  OpenAIResponsesCreateRequest,
  OpenAIResponsesResponse,
  OpenAITrademarkAnalysisProviderOptions,
  SerializedOpenAITrademarkAnalysisPrompt,
} from './openai-analysis-provider.types.js';
import { openAITrademarkAnalysisOutputFormat } from './openai-output-schema.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toStableJsonValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(toStableJsonValue);
  }
  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.keys(value)
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
      .filter((key) => value[key] !== undefined)
      .map((key) => [key, toStableJsonValue(value[key])]),
  );
};

const serializePrompt = (prompt: TrademarkAnalysisPrompt): string => {
  const payload: SerializedOpenAITrademarkAnalysisPrompt = {
    promptVersion: prompt.promptVersion,
    contextSchemaVersion: prompt.contextSchemaVersion,
    context: prompt.context,
    outputContract: prompt.outputContract,
  };
  return JSON.stringify(toStableJsonValue(payload));
};

const createRequest = (
  model: string,
  prompt: TrademarkAnalysisPrompt,
): OpenAIResponsesCreateRequest => ({
  model,
  instructions: prompt.systemInstruction,
  input: [
    {
      role: 'user',
      content: [
        { type: 'input_text', text: prompt.taskInstruction },
        { type: 'input_text', text: serializePrompt(prompt) },
      ],
    },
  ],
  text: { format: openAITrademarkAnalysisOutputFormat },
  store: false,
  stream: false,
});

const createOfficialClient = (apiKey: string): OpenAIResponsesClient => {
  const sdk = new OpenAI({ apiKey, maxRetries: 0 });
  return {
    create: async (request) =>
      sdk.responses.create(
        request as ResponseCreateParamsNonStreaming,
      ) as Promise<OpenAIResponsesResponse>,
  };
};

const validateOptions = (
  value: OpenAITrademarkAnalysisProviderOptions,
): {
  model: string;
  client: OpenAIResponsesClient;
} => {
  if (
    !isRecord(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Reflect.ownKeys(value).some((key) => typeof key !== 'string')
  ) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INVALID_CONFIGURATION',
      'A configuração do provider OpenAI é inválida.',
    );
  }

  const allowedKeys = new Set(['model', 'apiKey', 'client']);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INVALID_CONFIGURATION',
      'A configuração do provider OpenAI contém campos desconhecidos.',
    );
  }

  if (typeof value.model !== 'string' || value.model.trim().length === 0) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INVALID_CONFIGURATION',
      'Informe explicitamente um modelo OpenAI não vazio.',
    );
  }

  const hasApiKey = Object.hasOwn(value, 'apiKey');
  const hasClient = Object.hasOwn(value, 'client');
  if (hasApiKey === hasClient) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INVALID_CONFIGURATION',
      'Informe exatamente apiKey ou um cliente Responses injetável.',
    );
  }

  if (hasClient) {
    if (
      !isRecord(value.client) ||
      typeof value.client.create !== 'function'
    ) {
      throw new OpenAIAnalysisProviderError(
        'OPENAI_INVALID_CONFIGURATION',
        'O cliente Responses injetado é inválido.',
      );
    }
    return { model: value.model, client: value.client as OpenAIResponsesClient };
  }

  if (typeof value.apiKey !== 'string' || value.apiKey.trim().length === 0) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INVALID_CONFIGURATION',
      'A apiKey explícita do provider OpenAI é inválida.',
    );
  }
  return { model: value.model, client: createOfficialClient(value.apiKey) };
};

const getMessageContent = (output: unknown): unknown[] | undefined => {
  if (!Array.isArray(output)) {
    return undefined;
  }
  return output.flatMap((item) => {
    if (!isRecord(item) || item.type !== 'message' || !Array.isArray(item.content)) {
      return [];
    }
    return item.content;
  });
};

const extractContent = (
  response: OpenAIResponsesResponse,
): RawTrademarkAnalysisResponse => {
  if (!isRecord(response)) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_UNEXPECTED_RESPONSE',
      'A Responses API retornou uma estrutura inesperada.',
    );
  }

  if (response.status === 'incomplete') {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_INCOMPLETE_RESPONSE',
      'A Responses API não concluiu a geração da análise.',
      response.incomplete_details,
    );
  }

  const messageContent = getMessageContent(response.output);
  if (messageContent === undefined) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_UNEXPECTED_RESPONSE',
      'A Responses API não retornou a coleção de output esperada.',
    );
  }

  if (
    messageContent.some(
      (item) => isRecord(item) && item.type === 'refusal',
    )
  ) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_REFUSAL',
      'A OpenAI recusou gerar a análise solicitada.',
    );
  }

  if (response.status === 'failed') {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_REQUEST_FAILED',
      'A Responses API informou falha ao gerar a análise.',
      response.error,
    );
  }

  if (response.status !== 'completed') {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_UNEXPECTED_RESPONSE',
      'A Responses API retornou um status inesperado.',
    );
  }

  if (
    !messageContent.some(
      (item) => isRecord(item) && item.type === 'output_text',
    ) ||
    typeof response.output_text !== 'string'
  ) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_UNEXPECTED_RESPONSE',
      'A Responses API não retornou conteúdo textual estruturado.',
    );
  }

  if (response.output_text.trim().length === 0) {
    throw new OpenAIAnalysisProviderError(
      'OPENAI_EMPTY_OUTPUT',
      'A Responses API retornou conteúdo textual vazio.',
    );
  }

  return { content: response.output_text };
};

export class OpenAITrademarkAnalysisProvider
  implements TrademarkAnalysisProvider
{
  private readonly model: string;
  private readonly client: OpenAIResponsesClient;

  public constructor(options: OpenAITrademarkAnalysisProviderOptions) {
    const configuration = validateOptions(options);
    this.model = configuration.model;
    this.client = configuration.client;
  }

  public async generate(
    prompt: TrademarkAnalysisPrompt,
  ): Promise<RawTrademarkAnalysisResponse> {
    let response: OpenAIResponsesResponse;
    try {
      response = await this.client.create(createRequest(this.model, prompt));
    } catch (cause: unknown) {
      throw new OpenAIAnalysisProviderError(
        'OPENAI_REQUEST_FAILED',
        'Falha ao executar a requisição na Responses API.',
        cause,
      );
    }
    return extractContent(response);
  }
}
