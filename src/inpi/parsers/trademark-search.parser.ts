import { load, type CheerioAPI, type Cheerio } from 'cheerio';
import type { Element } from 'domhandler';

import { InpiParserError } from '../errors/inpi-parser.error.js';
import type {
  TrademarkSearchQuery,
  TrademarkSearchPage,
  TrademarkSearchResult,
} from '../types/trademark-search.types.js';

const requiredHeaders = [
  'Número',
  'Prioridade',
  'Marca',
  'Situação',
  'Titular',
  'Classe',
] as const;

type RequiredHeader = (typeof requiredHeaders)[number];

interface TrademarkSearchResultInternalMetadata {
  codPedido: string;
}

const internalMetadataByResult = new WeakMap<
  TrademarkSearchResult,
  TrademarkSearchResultInternalMetadata
>();

export const getTrademarkSearchResultInternalMetadata = (
  result: TrademarkSearchResult,
) => internalMetadataByResult.get(result);

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const parsePositiveInteger = (value: string, errorMessage: string) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InpiParserError('PAGINATION_NOT_FOUND', errorMessage);
  }

  return parsed;
};

const extractSummary = (pageText: string) => {
  const totalMatch = pageText.match(
    /Foram encontrados\s+(\d+)\s+processos que satisfazem à pesquisa/i,
  );
  if (!totalMatch?.[1]) {
    throw new InpiParserError(
      'RESULT_SUMMARY_NOT_FOUND',
      'Não foi possível determinar o total de resultados do INPI.',
    );
  }

  const paginationMatch = pageText.match(
    /Mostrando página\s+(\d+)\s+de\s+(\d+)/i,
  );
  if (!paginationMatch?.[1] || !paginationMatch[2]) {
    throw new InpiParserError(
      'PAGINATION_NOT_FOUND',
      'Não foi possível determinar a paginação dos resultados do INPI.',
    );
  }

  const totalResults = Number.parseInt(totalMatch[1], 10);
  if (!Number.isSafeInteger(totalResults) || totalResults < 0) {
    throw new InpiParserError(
      'RESULT_SUMMARY_NOT_FOUND',
      'O total de resultados do INPI é inválido.',
    );
  }

  const currentPage = parsePositiveInteger(
    paginationMatch[1],
    'A página atual dos resultados do INPI é inválida.',
  );
  const totalPages = parsePositiveInteger(
    paginationMatch[2],
    'O total de páginas dos resultados do INPI é inválido.',
  );

  if (currentPage > totalPages) {
    throw new InpiParserError(
      'PAGINATION_NOT_FOUND',
      'A página atual é maior que o total de páginas informado pelo INPI.',
    );
  }

  return { totalResults, currentPage, totalPages };
};

const extractMark = (pageText: string) => {
  const markMatch = pageText.match(/Marca:\s*["“]([^"”]+)["”]/i);
  if (!markMatch?.[1]) {
    throw new InpiParserError(
      'RESULT_SUMMARY_NOT_FOUND',
      'Não foi possível determinar a marca pesquisada no resultado do INPI.',
    );
  }

  return normalizeText(markMatch[1]);
};

const cellTexts = ($: CheerioAPI, row: Cheerio<Element>) =>
  row
    .children('th, td')
    .toArray()
    .map((cell) => normalizeText($(cell).text()));

const findResultTable = ($: CheerioAPI) => {
  const tables = $('table').toArray();
  const compatibleTables: Array<{
    table: Element;
    headerIndexes: Map<RequiredHeader, number>;
  }> = [];

  for (const table of tables) {
    const firstRow = $(table).find('tr').first();
    const headers = cellTexts($, firstRow);
    const headerIndexes = new Map<RequiredHeader, number>();

    for (const requiredHeader of requiredHeaders) {
      const headerIndex = headers.indexOf(requiredHeader);
      if (headerIndex >= 0) {
        headerIndexes.set(requiredHeader, headerIndex);
      }
    }

    if (headerIndexes.size === requiredHeaders.length) {
      compatibleTables.push({ table, headerIndexes });
    }
  }

  if (compatibleTables.length === 0) {
    throw new InpiParserError(
      'RESULT_TABLE_NOT_FOUND',
      'Tabela de resultados do INPI ausente ou com cabeçalhos incompatíveis.',
    );
  }

  if (compatibleTables.length > 1) {
    throw new InpiParserError(
      'INCOMPATIBLE_RESULT_TABLE',
      'Mais de uma tabela compatível com resultados foi encontrada.',
    );
  }

  const compatibleTable = compatibleTables[0];
  if (!compatibleTable) {
    throw new InpiParserError(
      'RESULT_TABLE_NOT_FOUND',
      'Tabela de resultados do INPI não encontrada.',
    );
  }

  return compatibleTable;
};

const parseResultRows = (
  $: CheerioAPI,
  table: Element,
  headerIndexes: Map<RequiredHeader, number>,
) => {
  const rows = $(table).find('tr').slice(1).toArray();
  const results: TrademarkSearchResult[] = [];
  const maximumRequiredIndex = Math.max(...headerIndexes.values());

  for (const rowElement of rows) {
    const row = $(rowElement);
    const cells = cellTexts($, row);
    const rowText = normalizeText(row.text());

    if (!rowText || /^Páginas de Resultados:/i.test(rowText)) {
      continue;
    }

    if (cells.length <= maximumRequiredIndex) {
      throw new InpiParserError(
        'UNEXPECTED_RESULT_ROW',
        `Linha de resultado com ${cells.length} células; eram necessárias ao menos ${maximumRequiredIndex + 1}.`,
      );
    }

    const valueFor = (header: RequiredHeader) => {
      const index = headerIndexes.get(header);
      if (index === undefined) {
        throw new InpiParserError(
          'INCOMPATIBLE_RESULT_TABLE',
          `Cabeçalho obrigatório ausente: ${header}.`,
        );
      }

      return cells[index] ?? '';
    };

    const result: TrademarkSearchResult = {
      processNumber: valueFor('Número'),
      priority: valueFor('Prioridade'),
      mark: valueFor('Marca'),
      status: valueFor('Situação'),
      holder: valueFor('Titular'),
      class: valueFor('Classe'),
    };

    if (
      !/^\d{9}$/.test(result.processNumber) ||
      Object.values(result).some((value) => value.length === 0)
    ) {
      throw new InpiParserError(
        'UNEXPECTED_RESULT_ROW',
        `Linha de resultado incompatível para o processo "${result.processNumber || 'desconhecido'}".`,
      );
    }

    const processNumberIndex = headerIndexes.get('Número');
    const processCell =
      processNumberIndex === undefined
        ? undefined
        : row.children('th, td').eq(processNumberIndex);
    const detailLinks = processCell
      ?.find('a[href]')
      .toArray()
      .filter(
        (link) => normalizeText($(link).text()) === result.processNumber,
      );
    const detailHref =
      detailLinks?.length === 1 && detailLinks[0]
        ? $(detailLinks[0]).attr('href')
        : undefined;
    let detailUrl: URL | undefined;
    try {
      detailUrl = detailHref
        ? new URL(detailHref, 'https://busca.inpi.gov.br/pePI/')
        : undefined;
    } catch {
      detailUrl = undefined;
    }
    const codPedido = detailUrl?.searchParams.get('CodPedido') ?? '';
    if (
      !detailUrl ||
      detailUrl.searchParams.get('Action') !== 'detail' ||
      !/^\d+$/.test(codPedido)
    ) {
      throw new InpiParserError(
        'RESULT_DETAIL_LINK_NOT_FOUND',
        `Link interno de detalhe ausente ou incompatível para o processo ${result.processNumber}.`,
      );
    }

    internalMetadataByResult.set(result, { codPedido });

    results.push(result);
  }

  return results;
};

export const parseTrademarkSearchHtml = (
  html: string,
  query: TrademarkSearchQuery,
): TrademarkSearchPage => {
  if (!html.trim()) {
    throw new InpiParserError('EMPTY_HTML', 'O HTML do INPI está vazio.');
  }

  const $ = load(html);
  const pageText = normalizeText($('body').text());
  const observedMark = extractMark(pageText);

  if (observedMark.localeCompare(query.mark, 'pt-BR', { sensitivity: 'base' }) !== 0) {
    throw new InpiParserError(
      'QUERY_MISMATCH',
      `A marca do HTML ("${observedMark}") difere da consulta informada ("${query.mark}").`,
    );
  }

  const summary = extractSummary(pageText);
  const { table, headerIndexes } = findResultTable($);
  const results = parseResultRows($, table, headerIndexes);

  if (results.length === 0 || results.length > summary.totalResults) {
    throw new InpiParserError(
      'UNEXPECTED_RESULT_ROW',
      'A quantidade de linhas válidas é incompatível com o total informado.',
    );
  }

  return {
    query,
    ...summary,
    resultsOnPage: results.length,
    results,
  };
};
