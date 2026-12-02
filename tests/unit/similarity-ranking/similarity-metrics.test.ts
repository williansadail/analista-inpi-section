import { describe, expect, it } from 'vitest';

import {
  containmentSimilarity,
  jaroWinklerSimilarity,
  levenshteinDistance,
  levenshteinSimilarity,
  normalizeTrademarkName,
  tokenCoverageSimilarity,
  tokenSimilarity,
} from '../../../src/index.js';

describe('normalizeTrademarkName', () => {
  it('preserva a forma conservadora e cria formas comparáveis', () => {
    expect(normalizeTrademarkName('  the-háus  ')).toEqual({
      conservative: 'THE-HÁUS',
      comparableWithAccents: 'THE HÁUS',
      comparable: 'THE HAUS',
      compact: 'THEHAUS',
      tokens: ['THE', 'HAUS'],
    });
  });

  it('rejeita nome sem letras ou números', () => {
    expect(() => normalizeTrademarkName(' -- ')).toThrowError(
      expect.objectContaining({ code: 'INVALID_TRADEMARK_NAME' }),
    );
  });
});

describe('Levenshtein', () => {
  it('calcula a distância clássica entre kitten e sitting', () => {
    expect(levenshteinDistance('KITTEN', 'SITTING')).toBe(3);
    expect(levenshteinSimilarity('KITTEN', 'SITTING')).toBe(0.571429);
  });

  it('define similaridade para strings vazias', () => {
    expect(levenshteinDistance('', '')).toBe(0);
    expect(levenshteinSimilarity('', '')).toBe(1);
    expect(levenshteinSimilarity('', 'ABC')).toBe(0);
  });

  it('opera sobre caracteres Unicode sem quebrar acentos', () => {
    expect(levenshteinDistance('CAFÉ', 'CAFE')).toBe(1);
  });
});

describe('Jaro-Winkler', () => {
  it('reproduz exemplos de referência', () => {
    expect(jaroWinklerSimilarity('MARTHA', 'MARHTA')).toBe(0.961111);
    expect(jaroWinklerSimilarity('DIXON', 'DICKSONX')).toBe(0.813333);
  });

  it('define os limites para igualdade e strings vazias', () => {
    expect(jaroWinklerSimilarity('ALPHA', 'ALPHA')).toBe(1);
    expect(jaroWinklerSimilarity('', '')).toBe(1);
    expect(jaroWinklerSimilarity('', 'ALPHA')).toBe(0);
  });
});

describe('tokenSimilarity', () => {
  it('calcula Jaccard sobre conjuntos de tokens', () => {
    expect(tokenSimilarity(['THE', 'HAUS'], ['HAUS', 'DESIGN'])).toBe(
      0.333333,
    );
  });

  it('ignora tokens repetidos e define o conjunto vazio', () => {
    expect(tokenSimilarity(['HAUS', 'HAUS'], ['HAUS'])).toBe(1);
    expect(tokenSimilarity([], [])).toBe(1);
    expect(tokenSimilarity([], ['HAUS'])).toBe(0);
  });
});

describe('containmentSimilarity', () => {
  it('sinaliza containment integral quando os tokens menores estão contidos', () => {
    expect(containmentSimilarity(['HAUS'], ['HAUS', 'DESIGN'])).toBe(1);
  });

  it('mede cobertura lexical parcial por caracteres compartilhados', () => {
    expect(
      containmentSimilarity(['THE', 'HAUS'], ['HAUS', 'DESIGN']),
    ).toBe(0.571429);
  });

  it('retorna zero sem tokens compartilhados', () => {
    expect(containmentSimilarity(['THE', 'HAUS'], ['CASA', 'BONITA'])).toBe(0);
  });
});

describe('tokenCoverageSimilarity', () => {
  it('retorna cobertura integral para tokens idênticos', () => {
    expect(
      tokenCoverageSimilarity(['ALPHA', 'TECH'], ['ALPHA', 'TECH']),
    ).toBe(1);
  });

  it('ignora a ordem dos tokens no matching ótimo', () => {
    expect(
      tokenCoverageSimilarity(['ALPHA', 'TECH'], ['TECH', 'ALPHA']),
    ).toBe(1);
    expect(
      tokenCoverageSimilarity(['CASA', 'BELLA'], ['BELLA', 'CASA']),
    ).toBe(1);
  });

  it('distingue correspondência parcial de cobertura integral', () => {
    const reordered = tokenCoverageSimilarity(
      ['ALPHA', 'TECH'],
      ['TECH', 'ALPHA'],
    );
    const partial = tokenCoverageSimilarity(
      ['ALPHA', 'TECH'],
      ['ALPHA', 'FOOD'],
    );

    expect(partial).toBe(0.5);
    expect(reordered).toBeGreaterThan(partial);
  });

  it('encontra o matching global em vez de escolher o melhor par imediato', () => {
    expect(
      tokenCoverageSimilarity(['A', 'B'], ['AB', 'AAC']),
    ).toBeCloseTo(5 / 12, 5);
  });

  it('penaliza tokens extras pelo maior número de tokens', () => {
    expect(
      tokenCoverageSimilarity(
        ['ALPHA', 'TECH'],
        ['ALPHA', 'TECH', 'DIGITAL'],
      ),
    ).toBe(0.666667);
  });

  it('penaliza token faltante pelo maior número de tokens', () => {
    expect(tokenCoverageSimilarity(['THE', 'HAUS'], ['HAUS'])).toBe(0.5);
  });

  it('reconhece erro ortográfico dentro de tokens correspondentes', () => {
    expect(tokenCoverageSimilarity(['DUOLINGO'], ['DUOLING'])).toBe(0.875);
    expect(
      tokenCoverageSimilarity(['MASTER', 'TECH'], ['MASTER', 'TEC']),
    ).toBe(0.875);
  });

  it('não reutiliza o mesmo token em correspondências repetidas', () => {
    expect(
      tokenCoverageSimilarity(['ALPHA', 'ALPHA'], ['ALPHA']),
    ).toBe(0.5);
  });

  it('define duas listas vazias como integralmente equivalentes', () => {
    expect(tokenCoverageSimilarity([], [])).toBe(1);
  });

  it('retorna zero quando somente uma lista está vazia', () => {
    expect(tokenCoverageSimilarity([], ['ALPHA'])).toBe(0);
    expect(tokenCoverageSimilarity(['ALPHA'], [])).toBe(0);
  });

  it('é simétrica', () => {
    const left = ['MASTER', 'SOFTWARE'];
    const right = ['MASTER', 'BEAUTY', 'DIGITAL'];

    expect(tokenCoverageSimilarity(left, right)).toBe(
      tokenCoverageSimilarity(right, left),
    );
  });

  it('permanece entre zero e um', () => {
    const examples = [
      [[], []],
      [['ALPHA'], []],
      [['ALPHA', 'TECH'], ['TECH', 'ALPHA']],
      [['ALPHA', 'TECH'], ['BETA', 'FOOD']],
      [['AI'], ['AI', 'SOLUTIONS']],
    ] as const;

    for (const [left, right] of examples) {
      const coverage = tokenCoverageSimilarity(left, right);
      expect(coverage).toBeGreaterThanOrEqual(0);
      expect(coverage).toBeLessThanOrEqual(1);
    }
  });

  it('é determinística para o mesmo conjunto de tokens', () => {
    const values = Array.from({ length: 10 }, () =>
      tokenCoverageSimilarity(
        ['ALPHA', 'TECH', 'DIGITAL'],
        ['DIGITAL', 'TEC', 'ALPHA'],
      ),
    );

    expect(new Set(values)).toHaveLength(1);
  });

  it('usa tokens reais sem recorrer à forma compacta', () => {
    expect(tokenCoverageSimilarity(['AB', 'C'], ['ABC'])).toBeCloseTo(
      1 / 3,
      5,
    );
    expect(tokenCoverageSimilarity(['AB', 'C'], ['A', 'BC'])).toBe(0.5);
  });
});
