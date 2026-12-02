import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisOutputValidationError,
  AnalysisProviderError,
  AnalysisTransportError,
  buildTrademarkAnalysisPrompt,
  executeTrademarkAnalysisProvider,
  FakeTrademarkAnalysisProvider,
  type RawTrademarkAnalysisResponse,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisPrompt,
  type TrademarkAnalysisProvider,
} from '../../../src/index.js';

const buildPrompt = (mark = 'ALPHA'): TrademarkAnalysisPrompt => {
  const context: TrademarkAnalysisContext = {
    schemaVersion: '1.0',
    subject: { mark, normalizedMark: mark },
    search: {
      plannedQueries: 2,
      occurrences: 0,
      uniqueResults: 0,
      candidatesAnalyzed: 0,
    },
    candidates: {
      items: [],
      included: 0,
      total: 0,
      truncated: false,
    },
  };
  return buildTrademarkAnalysisPrompt(context);
};

const validOutput = (mark = 'ALPHA') => ({
  outputSchemaVersion: '1.0',
  subject: { mark },
  summary: 'Pré-análise válida.',
  candidates: [],
  favorablePoints: [],
  attentionPoints: [],
  overallAttention: {
    level: 'indeterminate',
    rationale: 'Nenhum candidato foi avaliado.',
    factualBasis: [],
  },
  limitations: [],
});

describe('TrademarkAnalysisProvider', () => {
  it('aceita implementação provider-neutral do contrato generate', async () => {
    const response: RawTrademarkAnalysisResponse = { content: '{"ok":true}' };
    const provider: TrademarkAnalysisProvider = {
      generate: async () => ({ ...response }),
    };

    await expect(provider.generate(buildPrompt())).resolves.toEqual(response);
  });

  it('restringe o resultado de generate ao envelope bruto', async () => {
    const provider: TrademarkAnalysisProvider = {
      generate: async () => ({ content: '{}' }),
    };

    expect(Object.keys(await provider.generate(buildPrompt()))).toEqual([
      'content',
    ]);
  });
});

describe('FakeTrademarkAnalysisProvider', () => {
  it('retorna o content configurado sem interpretá-lo', async () => {
    const provider = new FakeTrademarkAnalysisProvider({
      content: 'conteúdo não JSON',
    });

    await expect(provider.generate(buildPrompt())).resolves.toEqual({
      content: 'conteúdo não JSON',
    });
  });

  it('captura a referência exata do prompt recebido', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });
    const prompt = buildPrompt();

    await provider.generate(prompt);

    expect(provider.calls[0]).toBe(prompt);
  });

  it('registra múltiplas chamadas', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });

    await provider.generate(buildPrompt('ALPHA'));
    await provider.generate(buildPrompt('BETA'));

    expect(provider.calls).toHaveLength(2);
  });

  it('preserva a ordem das chamadas', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });
    const first = buildPrompt('ALPHA');
    const second = buildPrompt('BETA');

    await provider.generate(first);
    await provider.generate(second);

    expect(provider.calls).toEqual([first, second]);
  });

  it('protege o histórico contra mutação externa do array retornado', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });
    await provider.generate(buildPrompt());

    const snapshot = provider.calls as TrademarkAnalysisPrompt[];
    snapshot.pop();

    expect(provider.calls).toHaveLength(1);
  });

  it('não modifica o prompt', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });
    const prompt = buildPrompt();
    const before = JSON.parse(JSON.stringify(prompt)) as unknown;

    await provider.generate(prompt);

    expect(prompt).toEqual(before);
  });

  it('não modifica a configuração recebida', async () => {
    const options = { content: '{"ok":true}' };
    const before = { ...options };
    const provider = new FakeTrademarkAnalysisProvider(options);

    await provider.generate(buildPrompt());

    expect(options).toEqual(before);
  });

  it('retorna um novo envelope a cada chamada', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });

    const first = await provider.generate(buildPrompt());
    const second = await provider.generate(buildPrompt());

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it('é determinístico para o mesmo conteúdo', async () => {
    const provider = new FakeTrademarkAnalysisProvider({
      content: '{"ok":true}',
    });

    await expect(provider.generate(buildPrompt())).resolves.toEqual({
      content: '{"ok":true}',
    });
    await expect(provider.generate(buildPrompt())).resolves.toEqual({
      content: '{"ok":true}',
    });
  });

  it('aceita content vazio para permitir simular EMPTY_RESPONSE', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '' });

    await expect(provider.generate(buildPrompt())).resolves.toEqual({
      content: '',
    });
  });

  it('não realiza chamada externa', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });
      await provider.generate(buildPrompt());
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('encapsula Error simulado em AnalysisProviderError', async () => {
    const cause = new Error('falha simulada');
    const provider = new FakeTrademarkAnalysisProvider({ error: cause });

    try {
      await provider.generate(buildPrompt());
      throw new Error('Era esperado erro do provider.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisProviderError);
      expect(error).toMatchObject({ code: 'PROVIDER_GENERATION_FAILED' });
      expect((error as Error).cause).toBe(cause);
    }
  });

  it('preserva a instância de AnalysisProviderError configurada', async () => {
    const configuredError = new AnalysisProviderError(
      'PROVIDER_GENERATION_FAILED',
      'Falha tipada simulada.',
    );
    const provider = new FakeTrademarkAnalysisProvider({
      error: configuredError,
    });

    await expect(provider.generate(buildPrompt())).rejects.toBe(configuredError);
  });

  it('registra a chamada que terminou em erro', async () => {
    const provider = new FakeTrademarkAnalysisProvider({
      error: new Error('falha'),
    });
    const prompt = buildPrompt();

    await expect(provider.generate(prompt)).rejects.toBeInstanceOf(
      AnalysisProviderError,
    );

    expect(provider.calls).toEqual([prompt]);
  });

  it.each([
    null,
    {},
    { content: 123 },
    { error: 'falha' },
    { content: '{}', error: new Error('falha') },
    { content: '{}', extra: true },
  ])('rejeita configuração fake inválida', (options) => {
    expect(
      () =>
        new FakeTrademarkAnalysisProvider(
          options as never,
        ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_FAKE_CONFIGURATION' }),
    );
  });
});

describe('executeTrademarkAnalysisProvider', () => {
  it('executa provider → transport → validator com output válido', async () => {
    const output = validOutput();
    const provider = new FakeTrademarkAnalysisProvider({
      content: JSON.stringify(output),
    });

    await expect(
      executeTrademarkAnalysisProvider(provider, buildPrompt()),
    ).resolves.toEqual(output);
  });

  it('preserva INVALID_JSON como AnalysisTransportError', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{invalid}' });

    await expect(
      executeTrademarkAnalysisProvider(provider, buildPrompt()),
    ).rejects.toMatchObject({
      name: 'AnalysisTransportError',
      code: 'INVALID_JSON',
    });
  });

  it('não converte AnalysisTransportError em erro do provider', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{invalid}' });

    try {
      await executeTrademarkAnalysisProvider(provider, buildPrompt());
      throw new Error('Era esperado erro de transporte.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisTransportError);
      expect(error).not.toBeInstanceOf(AnalysisProviderError);
    }
  });

  it('preserva AnalysisOutputValidationError', async () => {
    const provider = new FakeTrademarkAnalysisProvider({ content: '{}' });

    try {
      await executeTrademarkAnalysisProvider(provider, buildPrompt());
      throw new Error('Era esperado erro de validação.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisOutputValidationError);
      expect(error).not.toBeInstanceOf(AnalysisProviderError);
      expect(error).toMatchObject({
        code: 'UNSUPPORTED_OUTPUT_SCHEMA_VERSION',
      });
    }
  });

  it('preserva AnalysisProviderError sem iniciar parsing', async () => {
    const providerError = new AnalysisProviderError(
      'PROVIDER_GENERATION_FAILED',
      'Falha simulada.',
    );
    const provider = new FakeTrademarkAnalysisProvider({ error: providerError });
    const parseSpy = vi.spyOn(JSON, 'parse');
    try {
      await expect(
        executeTrademarkAnalysisProvider(provider, buildPrompt()),
      ).rejects.toBe(providerError);
      expect(parseSpy).not.toHaveBeenCalled();
    } finally {
      parseSpy.mockRestore();
    }
  });

  it('não tenta retry quando o provider falha', async () => {
    let calls = 0;
    const provider: TrademarkAnalysisProvider = {
      generate: async () => {
        calls += 1;
        throw new AnalysisProviderError(
          'PROVIDER_GENERATION_FAILED',
          'Falha simulada.',
        );
      },
    };

    await expect(
      executeTrademarkAnalysisProvider(provider, buildPrompt()),
    ).rejects.toBeInstanceOf(AnalysisProviderError);
    expect(calls).toBe(1);
  });

  it('não tenta reparar JSON inválido', async () => {
    const provider = new FakeTrademarkAnalysisProvider({
      content: '```json\n{"outputSchemaVersion":"1.0"}\n```',
    });

    await expect(
      executeTrademarkAnalysisProvider(provider, buildPrompt()),
    ).rejects.toMatchObject({ code: 'INVALID_JSON' });
  });

  it('não modifica o prompt no fluxo completo', async () => {
    const prompt = buildPrompt();
    const before = JSON.parse(JSON.stringify(prompt)) as unknown;
    const provider = new FakeTrademarkAnalysisProvider({
      content: JSON.stringify(validOutput()),
    });

    await executeTrademarkAnalysisProvider(provider, prompt);

    expect(prompt).toEqual(before);
  });

  it('retorna Promise de output, sem contrato de streaming', async () => {
    const provider = new FakeTrademarkAnalysisProvider({
      content: JSON.stringify(validOutput()),
    });
    const execution = executeTrademarkAnalysisProvider(provider, buildPrompt());

    expect(execution).toBeInstanceOf(Promise);
    await expect(execution).resolves.toEqual(validOutput());
  });

  it('permanece provider-neutral, sem modelo, credencial ou infraestrutura', () => {
    const sourceDirectory = join(process.cwd(), 'src', 'analysis-provider');
    const source = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
      .map((name) => readFileSync(join(sourceDirectory, name), 'utf8'))
      .join('\n');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map(
      (match) => match[1],
    );

    expect(imports.every((specifier) => specifier?.startsWith('.'))).toBe(true);
    expect(source).not.toMatch(
      /openai|anthropic|gemini|google generative|\bapiKey\b|\bmodel\s*:|\btemperature\b|\btop_p\b|\bmax_tokens\b|\bresponse_format\b|\bfetch\b|\bsetTimeout\b|\bReadableStream\b|\bAsyncIterator\b|Symbol\.asyncIterator/iu,
    );
  });
});
