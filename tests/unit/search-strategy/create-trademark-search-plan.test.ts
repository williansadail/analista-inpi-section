import { describe, expect, it } from 'vitest';

import {
  createTrademarkSearchPlan,
  SearchStrategyError,
} from '../../../src/index.js';

describe('createTrademarkSearchPlan', () => {
  it('planeja buscas completas e o candidato de THE HAUS em ordem estável', () => {
    expect(createTrademarkSearchPlan('THE HAUS')).toEqual({
      originalMark: 'THE HAUS',
      normalizedMark: 'THE HAUS',
      queries: [
        {
          term: 'THE HAUS',
          mode: 'exact',
          reason: 'full-mark-exact',
        },
        {
          term: 'THE HAUS',
          mode: 'radical',
          reason: 'full-mark-radical',
        },
        { term: 'HAUS', mode: 'radical', reason: 'candidate-core' },
      ],
    });
  });

  it('não duplica o radical completo de uma marca com um token', () => {
    expect(createTrademarkSearchPlan('DUOLINGO').queries).toEqual([
      {
        term: 'DUOLINGO',
        mode: 'exact',
        reason: 'full-mark-exact',
      },
      {
        term: 'DUOLINGO',
        mode: 'radical',
        reason: 'full-mark-radical',
      },
    ]);
  });

  it('cria um radical por token relevante sem gerar combinações', () => {
    expect(createTrademarkSearchPlan('ALPHA TECH').queries).toEqual([
      {
        term: 'ALPHA TECH',
        mode: 'exact',
        reason: 'full-mark-exact',
      },
      {
        term: 'ALPHA TECH',
        mode: 'radical',
        reason: 'full-mark-radical',
      },
      { term: 'ALPHA', mode: 'radical', reason: 'candidate-core' },
      { term: 'TECH', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('remove a stopword portuguesa DE dos candidatos', () => {
    const candidates = createTrademarkSearchPlan('CASA DE FESTAS').queries.slice(
      2,
    );

    expect(candidates).toEqual([
      { term: 'CASA', mode: 'radical', reason: 'candidate-core' },
      { term: 'FESTAS', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('remove as stopwords inglesas THE e OF dos candidatos', () => {
    const candidates = createTrademarkSearchPlan(
      'THE HOUSE OF MUSIC',
    ).queries.slice(2);

    expect(candidates).toEqual([
      { term: 'HOUSE', mode: 'radical', reason: 'candidate-core' },
      { term: 'MUSIC', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('normaliza whitespace sem alterar a entrada original', () => {
    const plan = createTrademarkSearchPlan('  THE   HAUS  ');

    expect(plan.originalMark).toBe('  THE   HAUS  ');
    expect(plan.normalizedMark).toBe('THE HAUS');
    expect(plan.queries[0]?.term).toBe('THE HAUS');
  });

  it('normaliza lowercase para um plano consistente em uppercase', () => {
    const lowercasePlan = createTrademarkSearchPlan('the haus');
    const uppercasePlan = createTrademarkSearchPlan('THE HAUS');

    expect(lowercasePlan.originalMark).toBe('the haus');
    expect(lowercasePlan.normalizedMark).toBe('THE HAUS');
    expect(lowercasePlan.queries).toEqual(uppercasePlan.queries);
  });

  it.each(['', '   \t\r\n', '---'])('rejeita entrada inválida %j', (mark) => {
    expect(() => createTrademarkSearchPlan(mark)).toThrowError(
      SearchStrategyError,
    );

    try {
      createTrademarkSearchPlan(mark);
    } catch (error) {
      expect((error as SearchStrategyError).code).toBe('INVALID_MARK');
    }
  });

  it('mantém apenas as buscas completas quando todos os tokens são stopwords', () => {
    expect(createTrademarkSearchPlan('THE OF AND').queries).toEqual([
      {
        term: 'THE OF AND',
        mode: 'exact',
        reason: 'full-mark-exact',
      },
      {
        term: 'THE OF AND',
        mode: 'radical',
        reason: 'full-mark-radical',
      },
    ]);
  });

  it('não cria consultas isoladas para tokens com menos de três caracteres úteis', () => {
    expect(createTrademarkSearchPlan('GO AI LAB').queries.slice(2)).toEqual([
      { term: 'LAB', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('deduplica tokens repetidos por termo e modalidade', () => {
    const plan = createTrademarkSearchPlan('ALPHA ALPHA BETA ALPHA');
    const identities = plan.queries.map(({ term, mode }) => `${mode}:${term}`);

    expect(new Set(identities).size).toBe(identities.length);
    expect(plan.queries.slice(2)).toEqual([
      { term: 'ALPHA', mode: 'radical', reason: 'candidate-core' },
      { term: 'BETA', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('limita candidatos aos cinco primeiros tokens relevantes', () => {
    expect(
      createTrademarkSearchPlan(
        'ONE TWO THREE FOUR FIVE SIX SEVEN',
      ).queries.slice(2),
    ).toEqual([
      { term: 'ONE', mode: 'radical', reason: 'candidate-core' },
      { term: 'TWO', mode: 'radical', reason: 'candidate-core' },
      { term: 'THREE', mode: 'radical', reason: 'candidate-core' },
      { term: 'FOUR', mode: 'radical', reason: 'candidate-core' },
      { term: 'FIVE', mode: 'radical', reason: 'candidate-core' },
    ]);
  });

  it('preserva acentos e não translitera tokens', () => {
    const plan = createTrademarkSearchPlan('café de arte');

    expect(plan.normalizedMark).toBe('CAFÉ DE ARTE');
    expect(plan.queries.slice(2)).toEqual([
      { term: 'CAFÉ', mode: 'radical', reason: 'candidate-core' },
      { term: 'ARTE', mode: 'radical', reason: 'candidate-core' },
    ]);
  });
});
