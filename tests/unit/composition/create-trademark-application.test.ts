import { describe, expect, it, vi } from 'vitest';

import {
  createTrademarkAnalysisApplication,
  DEFAULT_OPENAI_MODEL,
  InpiHttpClient,
  loadTrademarkApplicationConfigFromEnv,
  OpenAITrademarkAnalysisProvider,
  TrademarkCompositionError,
  type AnalyzeTrademarkApplicationInput,
  type TrademarkApplicationConfig,
  type TrademarkApplicationResult,
} from '../../../src/index.js';
import {
  createTrademarkAnalysisApplicationWithFactories,
  defaultTrademarkCompositionFactories,
  type TrademarkCompositionFactories,
} from '../../../src/composition/create-trademark-application.js';

const config = (): TrademarkApplicationConfig => ({
  openAiApiKey: 'secret-test-key',
  openAiModel: 'model-test',
});

const input = (): AnalyzeTrademarkApplicationInput => ({
  mark: 'ALPHA',
  businessDescription: 'Ensino digital',
  enrichmentLimit: 1,
});

const result = (): TrademarkApplicationResult => ({
  subject: {
    mark: 'ALPHA',
    normalizedMark: 'ALPHA',
    businessDescription: 'Ensino digital',
  },
  evidence: {
    metadata: {
      evidenceSchemaVersion: '1.0',
      collectedAt: '2026-08-16T12:00:00.000Z',
      source: 'INPI BuscaWeb',
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
    },
    searchPlan: [],
    executedSearches: [],
    uniqueResults: [],
    detailedProcesses: [],
    statistics: {
      plannedSearches: 0,
      executedSearches: 0,
      totalOccurrences: 0,
      uniqueProcesses: 0,
      detailedProcesses: 0,
      undetailedProcesses: 0,
    },
  },
  preliminaryAnalysis: {
    outputSchemaVersion: '1.0',
    subject: { mark: 'ALPHA', businessDescription: 'Ensino digital' },
    summary: 'Pré-análise fake.',
    candidates: [],
    favorablePoints: [],
    attentionPoints: [],
    overallAttention: {
      level: 'indeterminate',
      rationale: 'Dados insuficientes.',
      factualBasis: [],
    },
    limitations: [],
  },
  candidates: [],
  executionStatistics: {
    plannedQueries: 2,
    totalOccurrences: 0,
    totalUniqueResults: 0,
    rankedResults: 0,
    selectedCandidates: 0,
    enrichedCandidates: 0,
    contextCandidates: 0,
    estimatedMaximumRelocationSearches: 0,
    estimatedDetailRequests: 0,
  },
  summary: {
    mark: 'ALPHA',
    normalizedMark: 'ALPHA',
    totalUniqueResults: 0,
    selectedCandidates: 0,
    enrichedCandidates: 0,
    analyzedCandidates: 0,
    contextTruncated: false,
    outputSchemaVersion: '1.0',
  },
  warnings: [],
});

const createHarness = () => {
  const publicResult = result();
  const inpiClient = {
    searchTrademark: vi.fn(),
    getTrademarkProcess: vi.fn(),
  };
  const provider = { generate: vi.fn() };
  const createInpiClient =
    vi.fn<TrademarkCompositionFactories['createInpiClient']>(
      () => inpiClient,
    );
  const createProvider =
    vi.fn<TrademarkCompositionFactories['createProvider']>(
      () => provider,
    );
  const executeApplication =
    vi.fn<TrademarkCompositionFactories['executeApplication']>(
      async () => publicResult,
    );
  const factories = {
    createInpiClient,
    createProvider,
    executeApplication,
  } satisfies TrademarkCompositionFactories;

  return { factories, inpiClient, provider, publicResult };
};

describe('createTrademarkAnalysisApplication', () => {
  it('aceita configuração explícita válida', () => {
    const harness = createHarness();

    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        config(),
        harness.factories,
      ),
    ).not.toThrow();
  });

  it.each(['', '   '])('rejeita API key vazia: %j', (openAiApiKey) => {
    const harness = createHarness();

    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        { ...config(), openAiApiKey },
        harness.factories,
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPENAI_API_KEY' }),
    );
    expect(harness.factories.createProvider).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('rejeita modelo vazio: %j', (openAiModel) => {
    const harness = createHarness();

    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        { ...config(), openAiModel },
        harness.factories,
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPENAI_MODEL' }),
    );
  });

  it('rejeita configuração não estruturada', () => {
    const harness = createHarness();

    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        null as never,
        harness.factories,
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_COMPOSITION_CONFIG' }),
    );
  });

  it('rejeita campos desconhecidos sem citar seus valores', () => {
    const harness = createHarness();
    const extraSecret = 'extra-secret-value';

    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        { ...config(), extra: extraSecret } as never,
        harness.factories,
      ),
    ).toThrowError(
      expect.not.objectContaining({ message: expect.stringContaining(extraSecret) }),
    );
  });

  it('normaliza whitespace sem mutar a configuração original', () => {
    const harness = createHarness();
    const original = {
      openAiApiKey: '  secret-test-key  ',
      openAiModel: '  model-test  ',
    };
    const snapshot = structuredClone(original);

    createTrademarkAnalysisApplicationWithFactories(
      original,
      harness.factories,
    );

    expect(original).toEqual(snapshot);
    expect(harness.factories.createProvider).toHaveBeenCalledWith({
      openAiApiKey: 'secret-test-key',
      openAiModel: 'model-test',
    });
  });

  it('não instancia cliente INPI nem executa aplicação durante a criação', () => {
    const harness = createHarness();

    createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    expect(harness.factories.createInpiClient).not.toHaveBeenCalled();
    expect(harness.factories.executeApplication).not.toHaveBeenCalled();
  });

  it('não chama provider durante a criação', () => {
    const harness = createHarness();

    createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    expect(harness.provider.generate).not.toHaveBeenCalled();
  });

  it('cria a aplicação concreta sem request de rede', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const application = createTrademarkAnalysisApplication(config());
      expect(application.analyze).toBeTypeOf('function');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retorna somente a operação pública analyze', () => {
    const harness = createHarness();

    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    expect(Object.keys(application)).toEqual(['analyze']);
    expect(Object.isFrozen(application)).toBe(true);
  });

  it('analyze delega uma única vez para a Application Layer', async () => {
    const harness = createHarness();
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    await application.analyze(input());

    expect(harness.factories.executeApplication).toHaveBeenCalledTimes(1);
  });

  it('encaminha o mesmo input sem mutação', async () => {
    const harness = createHarness();
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );
    const applicationInput = input();
    const snapshot = structuredClone(applicationInput);

    await application.analyze(applicationInput);

    expect(harness.factories.executeApplication).toHaveBeenCalledWith(
      applicationInput,
      expect.any(Object),
    );
    expect(applicationInput).toEqual(snapshot);
  });

  it('propaga a mesma referência de resultado', async () => {
    const harness = createHarness();
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    await expect(application.analyze(input())).resolves.toBe(
      harness.publicResult,
    );
  });

  it('propaga erro da Application Layer sem encapsular ou tentar novamente', async () => {
    const harness = createHarness();
    const cause = new Error('Falha original da Application Layer.');
    harness.factories.executeApplication.mockRejectedValue(cause);
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    await expect(application.analyze(input())).rejects.toBe(cause);
    expect(harness.factories.executeApplication).toHaveBeenCalledTimes(1);
  });

  it('nunca inclui a chave nos erros de configuração', () => {
    const harness = createHarness();
    const secret = 'highly-sensitive-secret';
    let error: unknown;

    try {
      createTrademarkAnalysisApplicationWithFactories(
        { openAiApiKey: secret, openAiModel: '' },
        harness.factories,
      );
    } catch (cause) {
      error = cause;
    }

    expect(error).toBeInstanceOf(TrademarkCompositionError);
    expect(String(error)).not.toContain(secret);
  });

  it('não serializa chave ou configuração no objeto público', () => {
    const harness = createHarness();
    const secret = 'highly-sensitive-secret';
    const application = createTrademarkAnalysisApplicationWithFactories(
      { openAiApiKey: secret, openAiModel: 'model-test' },
      harness.factories,
    );

    expect(JSON.stringify(application)).toBe('{}');
    expect(JSON.stringify(application)).not.toContain(secret);
    expect(application).not.toHaveProperty('config');
    expect(application).not.toHaveProperty('dependencies');
    expect(application).not.toHaveProperty('provider');
  });

  it('conecta a mesma factory lazy aos dois papéis do INPI', async () => {
    const harness = createHarness();
    let capturedDependencies: Parameters<
      TrademarkCompositionFactories['executeApplication']
    >[1] | undefined;
    harness.factories.executeApplication.mockImplementation(
      async (_input, dependencies) => {
        capturedDependencies = dependencies;
        return harness.publicResult;
      },
    );
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    await application.analyze(input());
    const searchClient = capturedDependencies?.analysis.createSearchClient();
    const enrichmentClient =
      capturedDependencies?.analysis.createEnrichmentClient();

    expect(searchClient).toBe(harness.inpiClient);
    expect(enrichmentClient).toBe(harness.inpiClient);
    expect(harness.factories.createInpiClient).toHaveBeenCalledTimes(2);
  });

  it('conecta o provider criado às dependências da aplicação', async () => {
    const harness = createHarness();
    let capturedProvider: unknown;
    harness.factories.executeApplication.mockImplementation(
      async (_input, dependencies) => {
        capturedProvider = dependencies.provider;
        return harness.publicResult;
      },
    );
    const application = createTrademarkAnalysisApplicationWithFactories(
      config(),
      harness.factories,
    );

    await application.analyze(input());

    expect(capturedProvider).toBe(harness.provider);
  });

  it('as factories concretas produzem InpiHttpClient independentes', () => {
    const first = defaultTrademarkCompositionFactories.createInpiClient();
    const second = defaultTrademarkCompositionFactories.createInpiClient();

    expect(first).toBeInstanceOf(InpiHttpClient);
    expect(second).toBeInstanceOf(InpiHttpClient);
    expect(second).not.toBe(first);
  });

  it('a factory concreta produz OpenAITrademarkAnalysisProvider', () => {
    const provider = defaultTrademarkCompositionFactories.createProvider(
      config(),
    );

    expect(provider).toBeInstanceOf(OpenAITrademarkAnalysisProvider);
  });

  it('rejeita factories internas inválidas sem executar análise', () => {
    expect(() =>
      createTrademarkAnalysisApplicationWithFactories(
        config(),
        {} as TrademarkCompositionFactories,
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_COMPOSITION_CONFIG' }),
    );
  });

  it('mantém wiring determinístico com factories equivalentes', async () => {
    const firstHarness = createHarness();
    const secondHarness = createHarness();
    const first = createTrademarkAnalysisApplicationWithFactories(
      config(),
      firstHarness.factories,
    );
    const second = createTrademarkAnalysisApplicationWithFactories(
      config(),
      secondHarness.factories,
    );

    expect(await second.analyze(input())).toEqual(await first.analyze(input()));
    expect(Object.keys(second)).toEqual(Object.keys(first));
  });
});

describe('loadTrademarkApplicationConfigFromEnv', () => {
  it('carrega API key e modelo explícitos', () => {
    expect(
      loadTrademarkApplicationConfigFromEnv({
        OPENAI_API_KEY: 'secret-test-key',
        OPENAI_MODEL: 'custom-model',
      }),
    ).toEqual({
      openAiApiKey: 'secret-test-key',
      openAiModel: 'custom-model',
    });
  });

  it('rejeita ambiente sem OPENAI_API_KEY', () => {
    expect(() => loadTrademarkApplicationConfigFromEnv({})).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPENAI_API_KEY' }),
    );
  });

  it('usa default operacional quando OPENAI_MODEL está ausente', () => {
    expect(
      loadTrademarkApplicationConfigFromEnv({
        OPENAI_API_KEY: 'secret-test-key',
      }),
    ).toEqual({
      openAiApiKey: 'secret-test-key',
      openAiModel: DEFAULT_OPENAI_MODEL,
    });
    expect(DEFAULT_OPENAI_MODEL).toBe('gpt-5.6-terra');
  });

  it('não substitui OPENAI_MODEL explicitamente vazio pelo default', () => {
    expect(() =>
      loadTrademarkApplicationConfigFromEnv({
        OPENAI_API_KEY: 'secret-test-key',
        OPENAI_MODEL: '   ',
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPENAI_MODEL' }));
  });

  it('faz trim sem mutar o objeto de ambiente', () => {
    const environment = {
      OPENAI_API_KEY: '  secret-test-key  ',
      OPENAI_MODEL: '  custom-model  ',
    };
    const snapshot = structuredClone(environment);

    expect(loadTrademarkApplicationConfigFromEnv(environment)).toEqual({
      openAiApiKey: 'secret-test-key',
      openAiModel: 'custom-model',
    });
    expect(environment).toEqual(snapshot);
  });

  it('rejeita objeto de ambiente inválido', () => {
    expect(() =>
      loadTrademarkApplicationConfigFromEnv(null as never),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_COMPOSITION_CONFIG' }),
    );
  });
});
