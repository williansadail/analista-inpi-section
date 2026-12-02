import { readFile } from 'node:fs/promises';

import { load } from 'cheerio';
import { beforeAll, describe, expect, it } from 'vitest';

import { parseTrademarkSearchHtml } from '../../../src/inpi/parsers/trademark-search.parser.js';
import type { TrademarkSearchQuery } from '../../../src/inpi/types/trademark-search.types.js';

const exactFixtureUrl = new URL(
  '../../fixtures/inpi/trademark-search-exact-results.html',
  import.meta.url,
);
const radicalFixtureUrl = new URL(
  '../../fixtures/inpi/trademark-search-results.html',
  import.meta.url,
);
const exactQuery: TrademarkSearchQuery = {
  mark: 'SECTION',
  mode: 'exact',
};

let exactHtml: string;
let radicalHtml: string;

const resultTableShape = (html: string) => {
  const $ = load(html);
  const resultTable = $('table')
    .toArray()
    .find((table) => $(table).find('tr').first().text().includes('Número'));

  if (!resultTable) {
    throw new Error('Fixture sem tabela de resultados observada.');
  }

  const rows = $(resultTable).find('tr').toArray();
  return {
    headers: $(rows[0])
      .children('th, td')
      .toArray()
      .map((cell) => $(cell).text().replace(/\s+/g, ' ').trim()),
    resultColumnCounts: rows
      .slice(1, -1)
      .map((row) => $(row).children('th, td').length),
    paginationPrefix: $(rows.at(-1)).text().replace(/\s+/g, ' ').trim().split(':')[0],
  };
};

beforeAll(async () => {
  [exactHtml, radicalHtml] = await Promise.all([
    readFile(exactFixtureUrl, 'utf8'),
    readFile(radicalFixtureUrl, 'utf8'),
  ]);
});

describe('parseTrademarkSearchHtml — pesquisa Exata', () => {
  it('interpreta os três processos e preserva a consulta original', () => {
    const response = parseTrademarkSearchHtml(exactHtml, exactQuery);

    expect(response).toEqual({
      query: exactQuery,
      totalResults: 3,
      currentPage: 1,
      totalPages: 1,
      resultsOnPage: 3,
      results: [
        {
          processNumber: '816271577',
          priority: '21/06/1991',
          mark: 'SECTION',
          status: 'Arquivado',
          holder: 'STAGIO CALCADOS LIMITADA',
          class: '25 : 10',
        },
        {
          processNumber: '818229284',
          priority: '02/12/1994',
          mark: 'SECTION',
          status: 'Arquivado',
          holder: 'AGORA CALCADOS LTDA ME',
          class: '25 : 10',
        },
        {
          processNumber: '932020739',
          priority: '25/09/2023',
          mark: 'Section',
          status: 'Registro de marca em vigor',
          holder: 'SECTION EMPRESARIAL LTDA',
          class: 'NCL(12) 35',
        },
      ],
    });
    expect(response.query).toBe(exactQuery);
    expect(response.query.mark).toBe('SECTION');
    expect(response.query.mode).toBe('exact');
  });

  it('obtém a modalidade da consulta, sem inferi-la do HTML', () => {
    const radicalQueryForSameHtml: TrademarkSearchQuery = {
      mark: 'SECTION',
      mode: 'radical',
    };

    const exactResponse = parseTrademarkSearchHtml(exactHtml, exactQuery);
    const radicalResponse = parseTrademarkSearchHtml(
      exactHtml,
      radicalQueryForSameHtml,
    );

    expect(exactResponse.query.mode).toBe('exact');
    expect(radicalResponse.query.mode).toBe('radical');
    expect(radicalResponse.results).toEqual(exactResponse.results);
    expect(radicalResponse.totalResults).toBe(exactResponse.totalResults);
  });

  it('mantém a mesma estrutura relevante observada na resposta Radical', () => {
    const exactShape = resultTableShape(exactHtml);
    const radicalShape = resultTableShape(radicalHtml);

    expect(exactShape.headers).toEqual(radicalShape.headers);
    expect(new Set(exactShape.resultColumnCounts)).toEqual(new Set([8]));
    expect(new Set(radicalShape.resultColumnCounts)).toEqual(new Set([8]));
    expect(exactShape.paginationPrefix).toBe(radicalShape.paginationPrefix);

    const radicalResponse = parseTrademarkSearchHtml(radicalHtml, {
      mark: 'SECTION',
      mode: 'radical',
    });
    expect(radicalResponse).toMatchObject({
      query: { mark: 'SECTION', mode: 'radical' },
      totalResults: 27,
      currentPage: 1,
      totalPages: 2,
      resultsOnPage: 20,
    });
  });

  it('ignora conteúdo não estrutural adicionado ao documento', () => {
    const changedHtml = exactHtml
      .replace(
        '<body>',
        '<body><header>Texto institucional atualizado sem dados da pesquisa</header>',
      )
      .replace(
        '</body>',
        '<footer><a href="/ajuda">Nova navegação irrelevante</a></footer></body>',
      );

    expect(parseTrademarkSearchHtml(changedHtml, exactQuery)).toEqual(
      parseTrademarkSearchHtml(exactHtml, exactQuery),
    );
  });
});
