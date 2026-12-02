import { readFile } from 'node:fs/promises';

import { load } from 'cheerio';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  InpiParserError,
  type InpiParserErrorCode,
} from '../../../src/inpi/errors/inpi-parser.error.js';
import { parseTrademarkSearchHtml } from '../../../src/inpi/parsers/trademark-search.parser.js';
import type { TrademarkSearchQuery } from '../../../src/inpi/types/trademark-search.types.js';

const fixtureUrl = new URL(
  '../../fixtures/inpi/trademark-search-results.html',
  import.meta.url,
);
const query: TrademarkSearchQuery = {
  mark: 'SECTION',
  mode: 'radical',
};

let validHtml: string;

const expectParserError = (
  operation: () => unknown,
  expectedCode: InpiParserErrorCode,
) => {
  try {
    operation();
    throw new Error('Era esperado um InpiParserError.');
  } catch (error) {
    expect(error).toBeInstanceOf(InpiParserError);
    expect((error as InpiParserError).code).toBe(expectedCode);
  }
};

const findResultTable = (html: string) => {
  const $ = load(html);
  const resultTable = $('table')
    .toArray()
    .find((table) => $(table).find('tr').first().text().includes('Número'));

  if (!resultTable) {
    throw new Error('Fixture de resultado inválido para preparação do teste.');
  }

  return { $, resultTable };
};

beforeAll(async () => {
  validHtml = await readFile(fixtureUrl, 'utf8');
});

describe('parseTrademarkSearchHtml', () => {
  it('interpreta a resposta válida da pesquisa Radical por SECTION', () => {
    const response = parseTrademarkSearchHtml(validHtml, query);

    expect(response).toMatchObject({
      query,
      totalResults: 27,
      currentPage: 1,
      totalPages: 2,
      resultsOnPage: 20,
    });
    expect(response.results).toHaveLength(20);
    expect(response.results[0]).toEqual({
      processNumber: '816271577',
      priority: '21/06/1991',
      mark: 'SECTION',
      status: 'Arquivado',
      holder: 'STAGIO CALCADOS LIMITADA',
      class: '25 : 10',
    });
    expect(response.results.at(-1)).toEqual({
      processNumber: '909748985',
      priority: '20/05/2015',
      mark: 'INTERSECTION OF BRANDING AND SELLING',
      status: 'Pedido de registro de marca indeferido (mantido em grau de recurso)',
      holder: 'THE INTEGER GROUP, L.L.C.',
      class: 'NCL(10) 35',
    });
  });

  it('gera erro controlado quando a tabela de resultados está ausente', () => {
    const { $, resultTable } = findResultTable(validHtml);
    $(resultTable).remove();

    expectParserError(
      () => parseTrademarkSearchHtml($.html(), query),
      'RESULT_TABLE_NOT_FOUND',
    );
  });

  it('gera erro controlado para HTML vazio', () => {
    expectParserError(() => parseTrademarkSearchHtml('   ', query), 'EMPTY_HTML');
  });

  it('falha explicitamente quando um cabeçalho estrutural é alterado', () => {
    const changedHtml = validHtml.replace(
      '<td>Titular</td>',
      '<td>Proprietário</td>',
    );

    expectParserError(
      () => parseTrademarkSearchHtml(changedHtml, query),
      'RESULT_TABLE_NOT_FOUND',
    );
  });

  it('preserva caracteres acentuados depois da decodificação externa', () => {
    const response = parseTrademarkSearchHtml(validHtml, query);
    const accentedResult = response.results.find(
      (result) => result.processNumber === '827195354',
    );

    expect(accentedResult).toMatchObject({
      status: 'Arquivado',
      holder: 'SECTIONS COMÉRCIO E CONFECÇÕES LTDA - ME',
    });
    expect(response.results[14]?.status).toBe('Registro de marca em vigor');
  });

  it('rejeita uma linha de resultado com estrutura inesperada', () => {
    const { $, resultTable } = findResultTable(validHtml);
    $(resultTable).find('tr').eq(1).children('td').eq(6).remove();

    expectParserError(
      () => parseTrademarkSearchHtml($.html(), query),
      'UNEXPECTED_RESULT_ROW',
    );
  });

  it('exige o link interno de detalhe sem expô-lo no resultado público', () => {
    const { $, resultTable } = findResultTable(validHtml);
    const firstProcessCell = $(resultTable)
      .find('tr')
      .eq(1)
      .children('td')
      .first();
    firstProcessCell.find('a').replaceWith('816271577');

    expectParserError(
      () => parseTrademarkSearchHtml($.html(), query),
      'RESULT_DETAIL_LINK_NOT_FOUND',
    );
  });

  it('gera erro quando o total de resultados não pode ser determinado', () => {
    const changedHtml = validHtml.replace(
      'Foram encontrados 27 processos que satisfazem à pesquisa.',
      'Quantidade de processos indisponível.',
    );

    expectParserError(
      () => parseTrademarkSearchHtml(changedHtml, query),
      'RESULT_SUMMARY_NOT_FOUND',
    );
  });

  it('gera erro quando a paginação é incompatível', () => {
    const changedHtml = validHtml.replace(
      'Mostrando página 1 de 2.',
      'Mostrando página um de duas.',
    );

    expectParserError(
      () => parseTrademarkSearchHtml(changedHtml, query),
      'PAGINATION_NOT_FOUND',
    );
  });
});
