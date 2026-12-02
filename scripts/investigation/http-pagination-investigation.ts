import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { load } from 'cheerio';

import {
  INPI_COMMON_SEARCH_PARAMETERS,
  INPI_HTML_CHARSET,
  INPI_HTML_CONTENT_TYPE,
  INPI_HTTP_URLS,
  INPI_SEARCH_MODE_PARAMETERS,
} from '../../dist/inpi/http/inpi-http.constants.js';
import { InpiSession } from '../../dist/inpi/http/inpi-session.js';
import { parseTrademarkSearchHtml } from '../../dist/inpi/parsers/trademark-search.parser.js';
import type { TrademarkSearchResult } from '../../src/inpi/types/trademark-search.types.js';

const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');
const PLAYWRIGHT_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'pagination-playwright.json',
);
const OUTPUT_PATH = resolve(ARTIFACTS_DIRECTORY, 'pagination-http.json');

interface PlaywrightPage {
  totalResults: number;
  currentPage: number;
  totalPages: number;
  resultsOnPage: number;
  rows: string[][];
}

interface PlaywrightEvidence {
  observedPage2Link: {
    href: string;
    endpoint: string;
    queryParameters: Array<{ name: string; value: string }>;
  };
  page2Request: {
    method: string;
    postData: string | null;
  };
  page1: PlaywrightPage;
  page2: PlaywrightPage;
}

const decodeHtml = async (response: Response, step: string) => {
  if (response.status !== 200) {
    throw new Error(`${step} retornou HTTP ${response.status}.`);
  }

  const contentType = response.headers.get('content-type');
  if (!contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE)) {
    throw new Error(`${step} retornou Content-Type ${contentType ?? 'ausente'}.`);
  }
  const charset = contentType.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]?.toLowerCase();
  if (charset !== INPI_HTML_CHARSET) {
    throw new Error(`${step} retornou charset ${charset ?? 'ausente'}.`);
  }

  const html = new TextDecoder(INPI_HTML_CHARSET).decode(await response.arrayBuffer());
  if (!html.trim()) {
    throw new Error(`${step} retornou HTML vazio.`);
  }
  const visibleText = load(html)('body').text().replace(/\s+/g, ' ').trim();
  if (/captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições/i.test(visibleText)) {
    throw new Error(`Possível proteção encontrada em ${step}. Execução interrompida.`);
  }

  return { html, contentType };
};

const playwrightRows = (page: PlaywrightPage): TrademarkSearchResult[] =>
  page.rows.map((row) => ({
    processNumber: row[0] ?? '',
    priority: row[1] ?? '',
    mark: row[3] ?? '',
    status: row[5] ?? '',
    holder: row[6] ?? '',
    class: row[7] ?? '',
  }));

const evidence = JSON.parse(
  await readFile(PLAYWRIGHT_PATH, 'utf8'),
) as PlaywrightEvidence;
const observedPage2Url = new URL(evidence.observedPage2Link.href);
const observedPage2Parameters = Object.fromEntries(
  evidence.observedPage2Link.queryParameters.map(({ name, value }) => [name, value]),
);
if (
  evidence.page2Request.method !== 'GET' ||
  evidence.page2Request.postData !== null ||
  evidence.observedPage2Link.endpoint !== INPI_HTTP_URLS.trademarkSearch ||
  observedPage2Url.origin !== new URL(INPI_HTTP_URLS.trademarkSearch).origin ||
  observedPage2Parameters.Action !== 'nextPageMarca' ||
  observedPage2Parameters.page !== '2' ||
  evidence.observedPage2Link.queryParameters.length !== 2
) {
  throw new Error('A evidência Playwright da página 2 não corresponde ao contrato observado.');
}

const session = new InpiSession();
await session.ensureAnonymousSession();

const radicalParameters = INPI_SEARCH_MODE_PARAMETERS.radical;
const searchBody = new URLSearchParams({
  buscaExata: radicalParameters.buscaExata,
  txt: radicalParameters.txt,
  marca: 'SECTION',
  classeInter: INPI_COMMON_SEARCH_PARAMETERS.classeInter,
  registerPerPage: INPI_COMMON_SEARCH_PARAMETERS.registerPerPage,
  botao: INPI_COMMON_SEARCH_PARAMETERS.botao,
  Action: INPI_COMMON_SEARCH_PARAMETERS.Action,
  tipoPesquisa: INPI_COMMON_SEARCH_PARAMETERS.tipoPesquisa,
}).toString();

// Única busca deste experimento: POST inicial e GET sequencial da página 2.
const firstResponse = await session.request(INPI_HTTP_URLS.trademarkSearch, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: searchBody,
});
const firstDecoded = await decodeHtml(firstResponse, 'página 1');
const page1 = parseTrademarkSearchHtml(firstDecoded.html, {
  mark: 'SECTION',
  mode: 'radical',
});

const secondResponse = await session.request(evidence.observedPage2Link.href);
const secondDecoded = await decodeHtml(secondResponse, 'página 2');
const page2 = parseTrademarkSearchHtml(secondDecoded.html, {
  mark: 'SECTION',
  mode: 'radical',
});

const consolidatedResults = [...page1.results, ...page2.results];
const processNumbers = consolidatedResults.map(({ processNumber }) => processNumber);
const duplicateProcessNumbers = processNumbers.filter(
  (processNumber, index) => processNumbers.indexOf(processNumber) !== index,
);
const playwrightPage1Rows = playwrightRows(evidence.page1);
const playwrightPage2Rows = playwrightRows(evidence.page2);

const comparison = {
  page1StatusMatches: firstResponse.status === 200,
  page2StatusMatches: secondResponse.status === 200,
  page1CountMatches: page1.resultsOnPage === evidence.page1.resultsOnPage,
  page2CountMatches: page2.resultsOnPage === evidence.page2.resultsOnPage,
  totalMatches:
    page1.totalResults === evidence.page1.totalResults &&
    page2.totalResults === evidence.page2.totalResults,
  pageNumbersMatch:
    page1.currentPage === evidence.page1.currentPage &&
    page2.currentPage === evidence.page2.currentPage,
  totalPagesMatch:
    page1.totalPages === evidence.page1.totalPages &&
    page2.totalPages === evidence.page2.totalPages,
  page1RowsMatch: JSON.stringify(page1.results) === JSON.stringify(playwrightPage1Rows),
  page2RowsMatch: JSON.stringify(page2.results) === JSON.stringify(playwrightPage2Rows),
  noDuplicates: duplicateProcessNumbers.length === 0,
  consolidatedCountMatchesTotal: consolidatedResults.length === page1.totalResults,
};
const directHttpFullyMatched = Object.values(comparison).every(Boolean);

const result = {
  query: { mark: 'SECTION', mode: 'radical' },
  mechanism: {
    firstPage: {
      method: 'POST',
      endpoint: INPI_HTTP_URLS.trademarkSearch,
      parameters: Object.fromEntries(new URLSearchParams(searchBody)),
      status: firstResponse.status,
      contentType: firstDecoded.contentType,
    },
    page2: {
      method: 'GET',
      url: evidence.observedPage2Link.href,
      parameters: observedPage2Parameters,
      body: null,
      status: secondResponse.status,
      contentType: secondDecoded.contentType,
    },
    sameAnonymousSession: true,
    cookieKeptOnlyInMemory: true,
  },
  page1,
  page2,
  consolidated: {
    totalResults: page1.totalResults,
    resultsCount: consolidatedResults.length,
    uniqueProcessNumbers: new Set(processNumbers).size,
    duplicateProcessNumbers: [...new Set(duplicateProcessNumbers)],
    results: consolidatedResults,
  },
  comparisonWithPlaywright: {
    ...comparison,
    directHttpFullyMatched,
  },
};

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(result, null, 2));

if (!directHttpFullyMatched) {
  throw new Error('A paginação HTTP não coincidiu integralmente com o Playwright.');
}
