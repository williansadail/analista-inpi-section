import type { TrademarkAnalysisPrompt } from '../../analysis-prompt/analysis-prompt.types.js';

export interface OpenAIInputText {
  type: 'input_text';
  text: string;
}

export interface OpenAIUserInput {
  role: 'user';
  content: OpenAIInputText[];
}

export interface OpenAIResponsesCreateRequest {
  model: string;
  instructions: string;
  input: OpenAIUserInput[];
  text: {
    format: {
      type: 'json_schema';
      name: string;
      description: string;
      strict: true;
      schema: Record<string, unknown>;
    };
  };
  store: false;
  stream: false;
}

export interface OpenAIResponsesResponse {
  status?: unknown;
  output_text?: unknown;
  output?: unknown;
  incomplete_details?: unknown;
  error?: unknown;
}

export interface OpenAIResponsesClient {
  create(
    request: OpenAIResponsesCreateRequest,
  ): Promise<OpenAIResponsesResponse>;
}

export type OpenAITrademarkAnalysisProviderOptions =
  | {
      model: string;
      apiKey: string;
      client?: never;
    }
  | {
      model: string;
      client: OpenAIResponsesClient;
      apiKey?: never;
    };

export type OpenAIAnalysisProviderErrorCode =
  | 'OPENAI_INVALID_CONFIGURATION'
  | 'OPENAI_REQUEST_FAILED'
  | 'OPENAI_INCOMPLETE_RESPONSE'
  | 'OPENAI_REFUSAL'
  | 'OPENAI_EMPTY_OUTPUT'
  | 'OPENAI_UNEXPECTED_RESPONSE';

export interface SerializedOpenAITrademarkAnalysisPrompt {
  promptVersion: TrademarkAnalysisPrompt['promptVersion'];
  contextSchemaVersion: TrademarkAnalysisPrompt['contextSchemaVersion'];
  context: TrademarkAnalysisPrompt['context'];
  outputContract: TrademarkAnalysisPrompt['outputContract'];
}
