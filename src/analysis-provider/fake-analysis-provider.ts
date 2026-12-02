import type { TrademarkAnalysisPrompt } from '../analysis-prompt/analysis-prompt.types.js';
import type { RawTrademarkAnalysisResponse } from '../analysis-transport/analysis-transport.types.js';
import { AnalysisProviderError } from './analysis-provider.error.js';
import type {
  FakeTrademarkAnalysisProviderOptions,
  TrademarkAnalysisProvider,
} from './analysis-provider.types.js';

export class FakeTrademarkAnalysisProvider
  implements TrademarkAnalysisProvider
{
  private readonly configuredContent?: string;
  private readonly configuredError?: Error;
  private readonly receivedPrompts: TrademarkAnalysisPrompt[] = [];

  public constructor(options: FakeTrademarkAnalysisProviderOptions) {
    if (
      typeof options !== 'object' ||
      options === null ||
      Array.isArray(options) ||
      Object.getPrototypeOf(options) !== Object.prototype ||
      Reflect.ownKeys(options).some((key) => typeof key !== 'string')
    ) {
      throw new AnalysisProviderError(
        'INVALID_FAKE_CONFIGURATION',
        'A configuração do provider fake é inválida.',
      );
    }

    const keys = Object.keys(options);
    if (
      keys.length === 1 &&
      keys[0] === 'content' &&
      typeof options.content === 'string'
    ) {
      this.configuredContent = options.content;
      return;
    }
    if (
      keys.length === 1 &&
      keys[0] === 'error' &&
      options.error instanceof Error
    ) {
      this.configuredError = options.error;
      return;
    }

    throw new AnalysisProviderError(
      'INVALID_FAKE_CONFIGURATION',
      'Informe exatamente content textual ou um Error para o provider fake.',
    );
  }

  public get calls(): readonly TrademarkAnalysisPrompt[] {
    return [...this.receivedPrompts];
  }

  public async generate(
    prompt: TrademarkAnalysisPrompt,
  ): Promise<RawTrademarkAnalysisResponse> {
    this.receivedPrompts.push(prompt);

    if (this.configuredError !== undefined) {
      if (this.configuredError instanceof AnalysisProviderError) {
        throw this.configuredError;
      }
      throw new AnalysisProviderError(
        'PROVIDER_GENERATION_FAILED',
        'O provider fake foi configurado para simular uma falha.',
        this.configuredError,
      );
    }

    if (this.configuredContent === undefined) {
      throw new AnalysisProviderError(
        'INVALID_FAKE_CONFIGURATION',
        'O provider fake não possui resposta configurada.',
      );
    }
    return { content: this.configuredContent };
  }
}
