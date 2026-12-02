import { validateTrademarkPreliminaryAnalysisOutput } from '../analysis-output/validate-analysis-output.js';
import type {
  TrademarkAnalysisPrompt,
  TrademarkPreliminaryAnalysisOutput,
} from '../analysis-prompt/analysis-prompt.types.js';
import { AnalysisTransportError } from './analysis-transport.error.js';
import type { RawTrademarkAnalysisResponse } from './analysis-transport.types.js';

const extractContent = (rawResponse: RawTrademarkAnalysisResponse): string => {
  if (
    typeof rawResponse !== 'object' ||
    rawResponse === null ||
    Array.isArray(rawResponse) ||
    Object.getPrototypeOf(rawResponse) !== Object.prototype ||
    Reflect.ownKeys(rawResponse).length !== 1 ||
    !Object.hasOwn(rawResponse, 'content') ||
    typeof rawResponse.content !== 'string'
  ) {
    throw new AnalysisTransportError(
      'INVALID_RAW_RESPONSE',
      'A resposta bruta deve ser um objeto simples contendo apenas content textual.',
    );
  }
  return rawResponse.content;
};

export const parseTrademarkAnalysisResponse = (
  rawResponse: RawTrademarkAnalysisResponse,
): unknown => {
  const content = extractContent(rawResponse).trim();
  if (content.length === 0) {
    throw new AnalysisTransportError(
      'EMPTY_RESPONSE',
      'A resposta bruta está vazia.',
    );
  }

  try {
    return JSON.parse(content) as unknown;
  } catch (cause: unknown) {
    throw new AnalysisTransportError(
      'INVALID_JSON',
      'A resposta bruta não contém JSON válido e estrito.',
      cause,
    );
  }
};

export const parseAndValidateTrademarkAnalysisResponse = (
  prompt: TrademarkAnalysisPrompt,
  rawResponse: RawTrademarkAnalysisResponse,
): TrademarkPreliminaryAnalysisOutput =>
  validateTrademarkPreliminaryAnalysisOutput(
    prompt,
    parseTrademarkAnalysisResponse(rawResponse),
  );
