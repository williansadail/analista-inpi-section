import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisOutputValidationError,
  AnalysisTransportError,
  buildTrademarkAnalysisPrompt,
  parseAndValidateTrademarkAnalysisResponse,
  parseTrademarkAnalysisResponse,
  type RawTrademarkAnalysisResponse,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisContextCandidate,
} from '../../../src/index.js';

const candidate: TrademarkAnalysisContextCandidate = {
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
};

const context: TrademarkAnalysisContext = {
  schemaVersion: '1.0',
  subject: { mark: 'ALPHA', normalizedMark: 'ALPHA' },
  search: {
    plannedQueries: 2,
    occurrences: 1,
    uniqueResults: 1,
    candidatesAnalyzed: 1,
  },
  candidates: {
    items: [candidate],
    included: 1,
    total: 1,
    truncated: false,
  },
};

const buildPrompt = () => buildTrademarkAnalysisPrompt(context);

const minimumOutput = () => ({
  outputSchemaVersion: '1.0',
  subject: { mark: 'ALPHA' },
  summary: 'Pré-análise válida.',
  candidates: [],
  favorablePoints: [],
  attentionPoints: [],
  overallAttention: {
    level: 'indeterminate',
    rationale: 'Dados insuficientes.',
    factualBasis: [],
  },
  limitations: [],
});

const completeOutput = () => ({
  ...minimumOutput(),
  candidates: [
    {
      rank: 1,
      processNumber: '900000001',
      mark: 'ALPHA',
      nominativeAssessment: {
        level: 'attention',
        factualBasis: ['A marca é nominativamente idêntica.'],
        conciseInference: 'A identidade nominativa merece atenção.',
      },
      attentionLevel: 'high',
      rationale: 'Há identidade nominativa.',
      evidenceReferences: [
        { processNumber: '900000001', fields: ['mark'] },
      ],
    },
  ],
  favorablePoints: ['Contexto estruturado.'],
  attentionPoints: ['Existe anterioridade nominativamente idêntica.'],
  overallAttention: {
    level: 'high',
    rationale: 'A anterioridade merece revisão humana.',
    factualBasis: ['Um candidato conhecido foi avaliado.'],
  },
  limitations: ['Pré-análise não definitiva.'],
});

const raw = (content: string): RawTrademarkAnalysisResponse => ({ content });

describe('parseTrademarkAnalysisResponse', () => {
  it('faz parse de JSON válido', () => {
    expect(parseTrademarkAnalysisResponse(raw('{"foo":"bar"}'))).toEqual({
      foo: 'bar',
    });
  });

  it('aceita whitespace externo', () => {
    expect(
      parseTrademarkAnalysisResponse(raw('  \t {"foo":"bar"}  \n')),
    ).toEqual({ foo: 'bar' });
  });

  it('aceita CRLF externo', () => {
    expect(
      parseTrademarkAnalysisResponse(raw('\r\n{"foo":"bar"}\r\n')),
    ).toEqual({ foo: 'bar' });
  });

  it('rejeita content vazio', () => {
    expect(() => parseTrademarkAnalysisResponse(raw(''))).toThrowError(
      expect.objectContaining({ code: 'EMPTY_RESPONSE' }),
    );
  });

  it.each([' ', '\t', '\r\n', ' \t\r\n '])(
    'rejeita content somente com whitespace: %j',
    (content) => {
      expect(() => parseTrademarkAnalysisResponse(raw(content))).toThrowError(
        expect.objectContaining({ code: 'EMPTY_RESPONSE' }),
      );
    },
  );

  it.each([
    null,
    undefined,
    {},
    [],
    { content: 123 },
    { content: '{}', providerName: 'future' },
    new Date('2024-01-01T00:00:00.000Z'),
  ])('rejeita rawResponse inválida', (rawResponse) => {
    expect(() =>
      parseTrademarkAnalysisResponse(
        rawResponse as unknown as RawTrademarkAnalysisResponse,
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_RAW_RESPONSE' }),
    );
  });

  it('rejeita JSON quebrado', () => {
    expect(() => parseTrademarkAnalysisResponse(raw('{"foo":'))).toThrowError(
      expect.objectContaining({ code: 'INVALID_JSON' }),
    );
  });

  it('rejeita vírgula final', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(raw('{"foo":"bar",}')),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('rejeita aspas inválidas', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(raw("{'foo':'bar'}")),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('rejeita Markdown code fence', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(raw('```json\n{"foo":"bar"}\n```')),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('rejeita texto antes do JSON', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(
        raw('Aqui está a análise:\n{"foo":"bar"}'),
      ),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('rejeita texto depois do JSON', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(raw('{"foo":"bar"}\nFim da análise.')),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('rejeita múltiplos valores JSON concatenados', () => {
    expect(() =>
      parseTrademarkAnalysisResponse(raw('{"foo":1}{"bar":2}')),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_JSON' }));
  });

  it('retorna array JSON como unknown sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('[1,2,3]'))).toEqual([1, 2, 3]);
  });

  it('retorna string JSON como unknown sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('"abc"'))).toBe('abc');
  });

  it('retorna número JSON como unknown sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('123'))).toBe(123);
  });

  it('retorna boolean JSON como unknown sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('true'))).toBe(true);
  });

  it('retorna null JSON como unknown sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('null'))).toBeNull();
  });

  it('retorna objeto JSON vazio sem validar contrato', () => {
    expect(parseTrademarkAnalysisResponse(raw('{}'))).toEqual({});
  });

  it('preserva SyntaxError como cause de INVALID_JSON', () => {
    try {
      parseTrademarkAnalysisResponse(raw('{invalid}'));
      throw new Error('Era esperado erro de parsing.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisTransportError);
      expect(error).toMatchObject({ code: 'INVALID_JSON' });
      expect((error as Error).cause).toBeInstanceOf(SyntaxError);
    }
  });

  it('não inclui o conteúdo bruto na mensagem de INVALID_JSON', () => {
    const sensitiveContent = '{"segredo":"valor",}';

    try {
      parseTrademarkAnalysisResponse(raw(sensitiveContent));
      throw new Error('Era esperado erro de parsing.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisTransportError);
      expect((error as Error).message).not.toContain(sensitiveContent);
      expect((error as Error).message).not.toContain('segredo');
    }
  });

  it('não modifica rawResponse', () => {
    const rawResponse = raw('  {"foo":"bar"}  ');
    const before = { ...rawResponse };

    parseTrademarkAnalysisResponse(rawResponse);

    expect(rawResponse).toEqual(before);
  });

  it('é determinístico para a mesma resposta bruta', () => {
    const rawResponse = raw('{"foo":[1,2,3]}');

    expect(parseTrademarkAnalysisResponse(rawResponse)).toEqual(
      parseTrademarkAnalysisResponse(rawResponse),
    );
  });
});

describe('parseAndValidateTrademarkAnalysisResponse', () => {
  it('retorna output completo parseado e validado', () => {
    const output = completeOutput();

    expect(
      parseAndValidateTrademarkAnalysisResponse(
        buildPrompt(),
        raw(JSON.stringify(output)),
      ),
    ).toEqual(output);
  });

  it('delega JSON válido semanticamente inválido ao validador', () => {
    expect(() =>
      parseAndValidateTrademarkAnalysisResponse(buildPrompt(), raw('{}')),
    ).toThrowError(AnalysisOutputValidationError);
  });

  it('preserva AnalysisOutputValidationError sem converter', () => {
    try {
      parseAndValidateTrademarkAnalysisResponse(buildPrompt(), raw('{}'));
      throw new Error('Era esperado erro de validação.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisOutputValidationError);
      expect(error).not.toBeInstanceOf(AnalysisTransportError);
      expect(error).toMatchObject({
        code: 'UNSUPPORTED_OUTPUT_SCHEMA_VERSION',
        path: '$.outputSchemaVersion',
      });
    }
  });

  it('mantém INVALID_JSON separado de erro de validação', () => {
    try {
      parseAndValidateTrademarkAnalysisResponse(buildPrompt(), raw('{invalid}'));
      throw new Error('Era esperado erro de parsing.');
    } catch (error) {
      expect(error).toBeInstanceOf(AnalysisTransportError);
      expect(error).not.toBeInstanceOf(AnalysisOutputValidationError);
      expect(error).toMatchObject({ code: 'INVALID_JSON' });
    }
  });

  it.each(['[]', '"abc"', '123', 'null'])(
    'delega JSON primitivo ou coleção ao validador: %s',
    (content) => {
      expect(() =>
        parseAndValidateTrademarkAnalysisResponse(buildPrompt(), raw(content)),
      ).toThrowError(AnalysisOutputValidationError);
    },
  );

  it('não modifica prompt', () => {
    const prompt = buildPrompt();
    const before = JSON.parse(JSON.stringify(prompt)) as unknown;

    parseAndValidateTrademarkAnalysisResponse(
      prompt,
      raw(JSON.stringify(minimumOutput())),
    );

    expect(prompt).toEqual(before);
  });

  it('não modifica rawResponse durante parsing e validação', () => {
    const rawResponse = raw(JSON.stringify(minimumOutput()));
    const before = { ...rawResponse };

    parseAndValidateTrademarkAnalysisResponse(buildPrompt(), rawResponse);

    expect(rawResponse).toEqual(before);
  });

  it('não tenta reparar output semanticamente inválido', () => {
    const output = { ...minimumOutput(), outputSchemaVersion: '2.0' };

    expect(() =>
      parseAndValidateTrademarkAnalysisResponse(
        buildPrompt(),
        raw(JSON.stringify(output)),
      ),
    ).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_OUTPUT_SCHEMA_VERSION' }),
    );
  });

  it('não realiza chamada externa', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      parseAndValidateTrademarkAnalysisResponse(
        buildPrompt(),
        raw(JSON.stringify(minimumOutput())),
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('permanece provider-neutral, sem retry ou streaming', () => {
    const sourceDirectory = join(process.cwd(), 'src', 'analysis-transport');
    const source = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(sourceDirectory, name), 'utf8'))
      .join('\n');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map(
      (match) => match[1],
    );

    expect(imports.every((specifier) => specifier?.startsWith('.'))).toBe(true);
    expect(source).not.toMatch(
      /\bapiKey\b|\bmodel\s*:|\btemperature\b|\bmax_tokens\b|\bresponse_format\b|\bfetch\b|\bsetTimeout\b|\bReadableStream\b|\bAsyncIterator\b|Symbol\.asyncIterator/iu,
    );
  });
});
