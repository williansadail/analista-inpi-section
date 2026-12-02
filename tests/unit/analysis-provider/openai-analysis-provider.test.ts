import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisProviderError,
  buildTrademarkAnalysisPrompt,
  executeTrademarkAnalysisProvider,
  OpenAIAnalysisProviderError,
  OpenAITrademarkAnalysisProvider,
  trademarkPreliminaryAnalysisOutputJsonSchemaV1,
  type OpenAIResponsesClient,
  type OpenAIResponsesCreateRequest,
  type OpenAIResponsesResponse,
  type OpenAITrademarkAnalysisProviderOptions,
  type RawTrademarkAnalysisResponse,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisPrompt,
  type TrademarkAnalysisProvider,
} from '../../../src/index.js';

const buildPrompt = (businessDescription?: string): TrademarkAnalysisPrompt => {
  const context: TrademarkAnalysisContext = {
    schemaVersion: '1.0',
    subject: {
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
      ...(businessDescription === undefined ? {} : { businessDescription }),
    },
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

const validOutput = () => ({
  outputSchemaVersion: '1.0',
  subject: { mark: 'ALPHA' },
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

const buildCandidatePrompt = (): TrademarkAnalysisPrompt =>
  buildTrademarkAnalysisPrompt({
    schemaVersion: '1.0',
    subject: { mark: 'ALPHA', normalizedMark: 'ALPHA' },
    search: {
      plannedQueries: 2,
      occurrences: 1,
      uniqueResults: 1,
      candidatesAnalyzed: 1,
    },
    candidates: {
      items: [
        {
          rank: 1,
          processNumber: '900000001',
          mark: 'ALPHA',
          status: 'Registro em vigor',
          presentation: 'Nominativa',
          nature: 'Produto e/ou serviço',
          holder: 'TITULAR EXEMPLO',
          filingDate: '01/01/2020',
          nominativeSimilarity: {
            scoreType: 'computational-nominative-similarity',
            score: 100,
            exactMatch: true,
            normalizedExactMatch: true,
            metrics: {
              containment: 1,
              editSimilarity: 1,
              jaroWinkler: 1,
              tokenSimilarity: 1,
            },
          },
          provenance: {
            appearedInExactSearch: true,
            appearedInRadicalSearch: true,
            appearedInCandidateCoreSearch: false,
            origins: [
              { term: 'ALPHA', mode: 'exact', reason: 'full-mark-exact' },
            ],
          },
          classes: [],
          publications: { items: [], included: 0, total: 0, truncated: false },
          petitions: { items: [], included: 0, total: 0, truncated: false },
        },
      ],
      included: 1,
      total: 1,
      truncated: false,
    },
  });

const completeCandidateOutput = () => {
  const dimension = {
    level: 'indeterminate',
    factualBasis: ['Fato de exemplo.'],
    conciseInference: 'Inferência concisa de exemplo.',
  };
  return {
    ...validOutput(),
    candidates: [
      {
        rank: 1,
        processNumber: '900000001',
        mark: 'ALPHA',
        nominativeAssessment: dimension,
        phoneticAssessment: dimension,
        conceptualAssessment: dimension,
        goodsServicesAssessment: dimension,
        proceduralObservations: dimension,
        attentionLevel: 'indeterminate',
        rationale: 'Avaliação preliminar de exemplo.',
        evidenceReferences: [
          { processNumber: '900000001', fields: ['mark'] },
        ],
      },
    ],
  };
};

const completedResponse = (content: string): OpenAIResponsesResponse => ({
  status: 'completed',
  output_text: content,
  output: [
    {
      type: 'message',
      content: [{ type: 'output_text', text: content }],
    },
  ],
  incomplete_details: null,
  error: null,
});

class FakeOpenAIResponsesClient implements OpenAIResponsesClient {
  public readonly calls: OpenAIResponsesCreateRequest[] = [];

  public constructor(
    private readonly result: OpenAIResponsesResponse | Error,
  ) {}

  public async create(
    request: OpenAIResponsesCreateRequest,
  ): Promise<OpenAIResponsesResponse> {
    this.calls.push(request);
    if (this.result instanceof Error) {
      throw this.result;
    }
    return this.result;
  }
}

const createProvider = (
  client: OpenAIResponsesClient,
): OpenAITrademarkAnalysisProvider =>
  new OpenAITrademarkAnalysisProvider({ model: 'model-test', client });

const getRequest = async (
  response = completedResponse(JSON.stringify(validOutput())),
): Promise<{
  request: OpenAIResponsesCreateRequest;
  provider: OpenAITrademarkAnalysisProvider;
  client: FakeOpenAIResponsesClient;
  prompt: TrademarkAnalysisPrompt;
}> => {
  const client = new FakeOpenAIResponsesClient(response);
  const provider = createProvider(client);
  const prompt = buildPrompt();
  await provider.generate(prompt);
  const request = client.calls[0];
  if (request === undefined) {
    throw new Error('A chamada fake esperada não foi registrada.');
  }
  return { request, provider, client, prompt };
};

const expectOpenAIError = async (
  promise: Promise<unknown>,
  providerCode: OpenAIAnalysisProviderError['providerCode'],
): Promise<OpenAIAnalysisProviderError> => {
  try {
    await promise;
    throw new Error('Era esperado um erro do provider OpenAI.');
  } catch (error) {
    expect(error).toBeInstanceOf(OpenAIAnalysisProviderError);
    expect(error).toBeInstanceOf(AnalysisProviderError);
    expect(error).toMatchObject({
      code:
        providerCode === 'OPENAI_INVALID_CONFIGURATION'
          ? 'INVALID_PROVIDER_CONFIGURATION'
          : 'PROVIDER_GENERATION_FAILED',
      providerCode,
    });
    return error as OpenAIAnalysisProviderError;
  }
};

describe('OpenAITrademarkAnalysisProvider', () => {
  it('implementa o contrato TrademarkAnalysisProvider', async () => {
    const provider: TrademarkAnalysisProvider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse('{}')),
    );

    await expect(provider.generate(buildPrompt())).resolves.toEqual({
      content: '{}',
    });
  });

  it('encaminha uma chamada por prompt recebido', async () => {
    const { client } = await getRequest();
    expect(client.calls).toHaveLength(1);
  });

  it('envia exatamente o modelo configurado', async () => {
    const { request } = await getRequest();
    expect(request.model).toBe('model-test');
  });

  it('envia systemInstruction em instructions', async () => {
    const { request, prompt } = await getRequest();
    expect(request.instructions).toBe(prompt.systemInstruction);
  });

  it('envia taskInstruction sem alteração no primeiro bloco de input', async () => {
    const { request, prompt } = await getRequest();
    expect(request.input[0]?.content[0]).toEqual({
      type: 'input_text',
      text: prompt.taskInstruction,
    });
  });

  it('serializa somente o pacote provider-neutral no segundo bloco', async () => {
    const { request, prompt } = await getRequest();
    const serialized = request.input[0]?.content[1]?.text;
    expect(typeof serialized).toBe('string');
    expect(JSON.parse(serialized ?? '')).toEqual({
      context: prompt.context,
      contextSchemaVersion: prompt.contextSchemaVersion,
      outputContract: prompt.outputContract,
      promptVersion: prompt.promptVersion,
    });
  });

  it('serializa o mesmo prompt de forma determinística', async () => {
    const first = await getRequest();
    const second = await getRequest();
    expect(first.request.input).toEqual(second.request.input);
  });

  it('não inclui campos internos do INPI no envelope do provider', async () => {
    const { request } = await getRequest();
    const serialized = request.input[0]?.content[1]?.text ?? '';
    expect(serialized).not.toMatch(/CodPedido|cookie|session|set-cookie/iu);
  });

  it('usa Structured Outputs em text.format', async () => {
    const { request } = await getRequest();
    expect(request.text.format).toMatchObject({
      type: 'json_schema',
      strict: true,
      name: 'trademark_preliminary_analysis_1_0',
    });
  });

  it('envia o JSON Schema versionado exportado', async () => {
    const { request } = await getRequest();
    expect(request.text.format.schema).toBe(
      trademarkPreliminaryAnalysisOutputJsonSchemaV1,
    );
  });

  it('desabilita persistência de estado da resposta', async () => {
    const { request } = await getRequest();
    expect(request.store).toBe(false);
  });

  it('desabilita streaming explicitamente', async () => {
    const { request } = await getRequest();
    expect(request.stream).toBe(false);
  });

  it('retorna o envelope bruto mínimo', async () => {
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse('{"ok":true}')),
    );
    const response = await provider.generate(buildPrompt());
    expect(response).toEqual({ content: '{"ok":true}' });
    expect(Object.keys(response)).toEqual(['content']);
  });

  it('preserva exatamente o output_text, inclusive whitespace externo', async () => {
    const content = ' \n {"ok":true}\r\n ';
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse(content)),
    );
    await expect(provider.generate(buildPrompt())).resolves.toEqual({ content });
  });

  it('não faz parsing nem validação dentro do provider', () => {
    const source = readFileSync(
      join(
        process.cwd(),
        'src',
        'analysis-provider',
        'openai',
        'openai-analysis-provider.ts',
      ),
      'utf8',
    );
    expect(source).not.toMatch(/JSON\.parse|analysis-output|parse-analysis-response/gu);
  });

  it('não tenta reparar Markdown retornado', async () => {
    const content = '```json\n{"ok":true}\n```';
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse(content)),
    );
    await expect(provider.generate(buildPrompt())).resolves.toEqual({ content });
  });

  it('encapsula erro do cliente e preserva cause', async () => {
    const cause = new Error('falha fake');
    const error = await expectOpenAIError(
      createProvider(new FakeOpenAIResponsesClient(cause)).generate(buildPrompt()),
      'OPENAI_REQUEST_FAILED',
    );
    expect(error.cause).toBe(cause);
  });

  it('não tenta retry quando o cliente falha', async () => {
    const client = new FakeOpenAIResponsesClient(new Error('falha fake'));
    await expect(
      createProvider(client).generate(buildPrompt()),
    ).rejects.toBeInstanceOf(OpenAIAnalysisProviderError);
    expect(client.calls).toHaveLength(1);
  });

  it('desabilita também os retries padrão do SDK oficial', () => {
    const source = readFileSync(
      join(
        process.cwd(),
        'src',
        'analysis-provider',
        'openai',
        'openai-analysis-provider.ts',
      ),
      'utf8',
    );
    expect(source).toContain('new OpenAI({ apiKey, maxRetries: 0 })');
    expect(source).not.toMatch(/process\.env|timeout\s*:/gu);
  });

  it('rejeita output textual vazio', async () => {
    await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient(completedResponse(' \r\n ')),
      ).generate(buildPrompt()),
      'OPENAI_EMPTY_OUTPUT',
    );
  });

  it('rejeita refusal sem fabricar conteúdo', async () => {
    const response: OpenAIResponsesResponse = {
      status: 'completed',
      output_text: '',
      output: [
        {
          type: 'message',
          content: [{ type: 'refusal', refusal: 'recusa fake' }],
        },
      ],
    };
    await expectOpenAIError(
      createProvider(new FakeOpenAIResponsesClient(response)).generate(
        buildPrompt(),
      ),
      'OPENAI_REFUSAL',
    );
  });

  it('rejeita resposta incompleta e preserva detalhes como cause', async () => {
    const details = { reason: 'max_output_tokens' };
    const error = await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient({
          status: 'incomplete',
          output_text: '',
          output: [],
          incomplete_details: details,
        }),
      ).generate(buildPrompt()),
      'OPENAI_INCOMPLETE_RESPONSE',
    );
    expect(error.cause).toBe(details);
  });

  it('rejeita status failed e preserva erro retornado', async () => {
    const cause = { code: 'provider_failure' };
    const error = await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient({
          status: 'failed',
          output_text: '',
          output: [],
          error: cause,
        }),
      ).generate(buildPrompt()),
      'OPENAI_REQUEST_FAILED',
    );
    expect(error.cause).toBe(cause);
  });

  it.each(['queued', 'in_progress', 'cancelled', undefined])(
    'rejeita status inesperado: %s',
    async (status) => {
      await expectOpenAIError(
        createProvider(
          new FakeOpenAIResponsesClient({
            status,
            output_text: '{}',
            output: [
              {
                type: 'message',
                content: [{ type: 'output_text', text: '{}' }],
              },
            ],
          }),
        ).generate(buildPrompt()),
        'OPENAI_UNEXPECTED_RESPONSE',
      );
    },
  );

  it('rejeita ausência da coleção output', async () => {
    await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient({
          status: 'completed',
          output_text: '{}',
        }),
      ).generate(buildPrompt()),
      'OPENAI_UNEXPECTED_RESPONSE',
    );
  });

  it('rejeita ausência de item output_text', async () => {
    await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient({
          status: 'completed',
          output_text: '{}',
          output: [{ type: 'reasoning' }],
        }),
      ).generate(buildPrompt()),
      'OPENAI_UNEXPECTED_RESPONSE',
    );
  });

  it('rejeita output_text não textual', async () => {
    await expectOpenAIError(
      createProvider(
        new FakeOpenAIResponsesClient({
          status: 'completed',
          output_text: { value: '{}' },
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: '{}' }],
            },
          ],
        }),
      ).generate(buildPrompt()),
      'OPENAI_UNEXPECTED_RESPONSE',
    );
  });

  it('funciona com cliente injetado sem API key', async () => {
    const client = new FakeOpenAIResponsesClient(completedResponse('{}'));
    const options: OpenAITrademarkAnalysisProviderOptions = {
      model: 'model-test',
      client,
    };
    await expect(
      new OpenAITrademarkAnalysisProvider(options).generate(buildPrompt()),
    ).resolves.toEqual({ content: '{}' });
  });

  it.each([
    null,
    {},
    { model: '', client: { create: vi.fn() } },
    { model: 'model-test' },
    { model: 'model-test', client: {} },
    { model: 'model-test', client: { create: vi.fn() }, extra: true },
  ])('rejeita configuração inválida sem consultar environment', (options) => {
    expect(
      () => new OpenAITrademarkAnalysisProvider(options as never),
    ).toThrowError(
      expect.objectContaining({
        code: 'INVALID_PROVIDER_CONFIGURATION',
        providerCode: 'OPENAI_INVALID_CONFIGURATION',
      }),
    );
  });

  it('não modifica o prompt', async () => {
    const prompt = buildPrompt('Serviços de exemplo');
    const before = structuredClone(prompt);
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse('{}')),
    );
    await provider.generate(prompt);
    expect(prompt).toEqual(before);
  });

  it('não modifica a configuração recebida', async () => {
    const client = new FakeOpenAIResponsesClient(completedResponse('{}'));
    const options = { model: 'model-test', client } as const;
    const before = { ...options };
    const provider = new OpenAITrademarkAnalysisProvider(options);
    await provider.generate(buildPrompt());
    expect(options).toEqual(before);
  });

  it('não vaza metadata OpenAI no RawTrademarkAnalysisResponse', async () => {
    const provider = createProvider(
      new FakeOpenAIResponsesClient({
        ...completedResponse('{}'),
        id: 'response_fake',
        model: 'model-test',
        usage: { total_tokens: 10 },
      } as OpenAIResponsesResponse),
    );
    const result: RawTrademarkAnalysisResponse = await provider.generate(
      buildPrompt(),
    );
    expect(result).toEqual({ content: '{}' });
  });

  it('não realiza chamada externa com o cliente fake', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      await createProvider(
        new FakeOpenAIResponsesClient(completedResponse('{}')),
      ).generate(buildPrompt());
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('não introduz fan-out ou chamadas concorrentes internas', async () => {
    const client = new FakeOpenAIResponsesClient(completedResponse('{}'));
    await createProvider(client).generate(buildPrompt());
    expect(client.calls).toHaveLength(1);
  });

  it('integra provider, transport e validator offline', async () => {
    const output = validOutput();
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse(JSON.stringify(output))),
    );
    await expect(
      executeTrademarkAnalysisProvider(provider, buildPrompt()),
    ).resolves.toEqual(output);
  });

  it('mantém schema e validator alinhados para candidato com todas as dimensões', async () => {
    const output = completeCandidateOutput();
    const provider = createProvider(
      new FakeOpenAIResponsesClient(completedResponse(JSON.stringify(output))),
    );
    await expect(
      executeTrademarkAnalysisProvider(provider, buildCandidatePrompt()),
    ).resolves.toEqual(output);
  });
});
