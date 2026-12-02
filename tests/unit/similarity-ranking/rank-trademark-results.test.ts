import { describe, expect, it } from 'vitest';

import {
  rankTrademarkResults,
  type ExecutedTrademarkResult,
} from '../../../src/index.js';

const executedResult = (
  processNumber: string,
  mark: string,
  overrides: Partial<ExecutedTrademarkResult> = {},
): ExecutedTrademarkResult => ({
  processNumber,
  priority: '01/01/2020',
  mark,
  status: 'Em exame',
  holder: 'TITULAR EXEMPLO',
  class: '09',
  origins: [
    {
      term: mark,
      mode: 'radical',
      reason: 'candidate-core',
    },
  ],
  ...overrides,
});

const rankOne = (targetMark: string, candidateMark: string) =>
  rankTrademarkResults({
    targetMark,
    results: [executedResult('900000001', candidateMark)],
  }).results[0]!;

describe('rankTrademarkResults', () => {
  it('atribui score máximo a THE HAUS idêntica', () => {
    const ranked = rankOne('THE HAUS', 'THE HAUS');

    expect(ranked.score).toBe(100);
    expect(ranked.metrics).toMatchObject({
      exactMatch: true,
      normalizedExactMatch: true,
    });
  });

  it('atribui similaridade normalizada muito alta a THE-HAUS', () => {
    const ranked = rankOne('THE HAUS', 'THE-HAUS');

    expect(ranked.score).toBe(98);
    expect(ranked.metrics.exactMatch).toBe(false);
    expect(ranked.metrics.normalizedExactMatch).toBe(true);
  });

  it('mantém HAUS abaixo do exact e com containment forte', () => {
    const ranked = rankOne('THE HAUS', 'HAUS');

    expect(ranked.score).toBeGreaterThan(50);
    expect(ranked.score).toBeLessThan(100);
    expect(ranked.metrics.containment).toBe(1);
    expect(ranked.metrics.tokenSimilarity).toBe(0.5);
  });

  it('reconhece proximidade ortográfica entre THE HAUS e THE HOUSE', () => {
    const ranked = rankOne('THE HAUS', 'THE HOUSE');

    expect(ranked.score).toBeGreaterThan(70);
    expect(ranked.metrics.editSimilarity).toBeGreaterThan(0.7);
    expect(ranked.metrics.jaroWinkler).toBeGreaterThan(0.9);
  });

  it('combina token compartilhado e containment em HAUS DESIGN', () => {
    const ranked = rankOne('THE HAUS', 'HAUS DESIGN');

    expect(ranked.metrics.tokenSimilarity).toBeGreaterThan(0);
    expect(ranked.metrics.containment).toBeGreaterThan(0);
    expect(ranked.score).toBeLessThan(98);
  });

  it('mantém CASA BONITA com similaridade inferior aos casos relacionados', () => {
    const unrelated = rankOne('THE HAUS', 'CASA BONITA');
    const related = rankOne('THE HAUS', 'THE HOUSE');

    expect(unrelated.score).toBeLessThan(related.score);
    expect(unrelated.metrics.tokenSimilarity).toBe(0);
    expect(unrelated.metrics.containment).toBe(0);
  });

  it('atribui máximo a DUOLINGO idêntica', () => {
    expect(rankOne('DUOLINGO', 'DUOLINGO').score).toBe(100);
  });

  it('atribui score alto a DUOLING', () => {
    const ranked = rankOne('DUOLINGO', 'DUOLING');

    expect(ranked.score).toBeGreaterThan(70);
    expect(ranked.score).toBeLessThan(100);
  });

  it('trata CHATGPT e CHAT GPT como normalized exact match', () => {
    expect(rankOne('CHATGPT', 'CHAT GPT')).toMatchObject({
      score: 98,
      metrics: { exactMatch: false, normalizedExactMatch: true },
    });
  });

  it('ignora acentos em normalized exact match', () => {
    expect(rankOne('CAFÉ', 'CAFE')).toMatchObject({
      score: 98,
      metrics: { exactMatch: false, normalizedExactMatch: true },
    });
  });

  it('normaliza pontuação simples', () => {
    expect(rankOne('ALPHA-TECH', 'ALPHA TECH')).toMatchObject({
      score: 98,
      metrics: { exactMatch: false, normalizedExactMatch: true },
    });
  });

  it('preserva a ordem do executor quando todos os desempates são iguais', () => {
    const first = executedResult('900000001', 'ALPHA');
    const second = executedResult('900000002', 'ALPHA');

    const ranking = rankTrademarkResults({
      targetMark: 'BETA',
      results: [first, second],
    });

    expect(ranking.results.map(({ result }) => result)).toEqual([first, second]);
  });

  it('ordena por score decrescente sem alterar a entrada', () => {
    const exact = executedResult('900000001', 'THE HAUS');
    const unrelated = executedResult('900000002', 'CASA BONITA');
    const close = executedResult('900000003', 'THE HOUSE');
    const input = [unrelated, exact, close];

    const ranking = rankTrademarkResults({ targetMark: 'THE HAUS', results: input });

    expect(ranking.results.map(({ result }) => result.mark)).toEqual([
      'THE HAUS',
      'THE HOUSE',
      'CASA BONITA',
    ]);
    expect(input).toEqual([unrelated, exact, close]);
  });

  it('mantém score e métricas dentro dos intervalos públicos', () => {
    const candidates = ['THE HAUS', 'HAUS', 'THE HOUSE', 'CASA BONITA'].map(
      (mark, index) => executedResult(`90000000${index + 1}`, mark),
    );
    const ranking = rankTrademarkResults({
      targetMark: 'THE HAUS',
      results: candidates,
    });

    for (const ranked of ranking.results) {
      expect(ranked.score).toBeGreaterThanOrEqual(0);
      expect(ranked.score).toBeLessThanOrEqual(100);
      for (const metric of [
        ranked.metrics.containment,
        ranked.metrics.editSimilarity,
        ranked.metrics.jaroWinkler,
        ranked.metrics.tokenSimilarity,
      ]) {
        expect(metric).toBeGreaterThanOrEqual(0);
        expect(metric).toBeLessThanOrEqual(1);
      }
    }
  });

  it('retorna ranking vazio para lista vazia', () => {
    expect(rankTrademarkResults({ targetMark: 'ALPHA', results: [] })).toEqual({
      targetMark: 'ALPHA',
      normalizedTargetMark: 'ALPHA',
      results: [],
    });
  });

  it('rejeita target inválido', () => {
    expect(() => rankTrademarkResults({ targetMark: ' -- ', results: [] })).toThrowError(
      expect.objectContaining({ code: 'INVALID_TRADEMARK_NAME' }),
    );
  });

  it('rejeita processNumber duplicado explicitamente', () => {
    expect(() =>
      rankTrademarkResults({
        targetMark: 'ALPHA',
        results: [
          executedResult('900000001', 'ALPHA'),
          executedResult('900000001', 'BETA'),
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: 'DUPLICATE_PROCESS_NUMBER' }));
  });

  it('preserva origins sem usá-las para alterar o score', () => {
    const oneOrigin = executedResult('900000001', 'ALPHA');
    const threeOrigins = executedResult('900000002', 'ALPHA', {
      origins: [
        ...oneOrigin.origins,
        { term: 'ALPHA', mode: 'exact', reason: 'full-mark-exact' },
        { term: 'ALPHA BETA', mode: 'radical', reason: 'full-mark-radical' },
      ],
    });

    const ranking = rankTrademarkResults({
      targetMark: 'ALPHA',
      results: [oneOrigin, threeOrigins],
    });

    expect(ranking.results[0]?.score).toBe(ranking.results[1]?.score);
    expect(ranking.results[0]?.result).toBe(oneOrigin);
    expect(ranking.results[1]?.result).toBe(threeOrigins);
    expect(ranking.results[1]?.result.origins).toHaveLength(3);
  });

  it('não usa status no score quando os nomes são iguais', () => {
    const first = executedResult('900000001', 'ALPHA', { status: 'Em exame' });
    const second = executedResult('900000002', 'ALPHA', { status: 'Arquivada' });
    const ranking = rankTrademarkResults({
      targetMark: 'ALPHA',
      results: [first, second],
    });

    expect(ranking.results[0]?.score).toBe(ranking.results[1]?.score);
  });

  it('não usa classe no score quando os nomes são iguais', () => {
    const first = executedResult('900000001', 'ALPHA', { class: '09' });
    const second = executedResult('900000002', 'ALPHA', { class: '42' });
    const ranking = rankTrademarkResults({
      targetMark: 'ALPHA',
      results: [first, second],
    });

    expect(ranking.results[0]?.score).toBe(ranking.results[1]?.score);
  });

  it('preserva exatamente o ranking de referência da v0.8.1', () => {
    const marks = [
      'THE HAUS',
      'THE-HAUS',
      'THE HOUSE',
      'HAUS',
      'HAUS DESIGN',
      'CASA BONITA',
    ];
    const ranking = rankTrademarkResults({
      targetMark: 'THE HAUS',
      results: marks.map((mark, index) =>
        executedResult(String(900000001 + index), mark),
      ),
    });

    expect(
      ranking.results.map(({ result, score }) => ({ mark: result.mark, score })),
    ).toEqual([
      { mark: 'THE HAUS', score: 100 },
      { mark: 'THE-HAUS', score: 98 },
      { mark: 'THE HOUSE', score: 76.72 },
      { mark: 'HAUS', score: 53.12 },
      { mark: 'HAUS DESIGN', score: 40.41 },
      { mark: 'CASA BONITA', score: 17.16 },
    ]);
    expect(ranking.results[0]?.metrics).not.toHaveProperty('tokenCoverage');
  });
});
