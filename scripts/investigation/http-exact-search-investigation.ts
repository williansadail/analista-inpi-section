import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { load } from 'cheerio';

import { parseTrademarkSearchHtml } from '../../dist/inpi/parsers/trademark-search.parser.js';
import type { TrademarkSearchResult } from '../../src/inpi/types/trademark-search.types.js';
import {
  INPI_HTML_CHARSET,
  INPI_HTML_CONTENT_TYPE,
  INPI_HTTP_URLS,
} from '../../dist/inpi/http/inpi-http.constants.js';
import { InpiSession } from '../../dist/inpi/http/inpi-session.js';

const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');
const PLAYWRIGHT_RESULT_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'exact-search-result.json',
);
const OUTPUT_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'http-exact-search-result.json',
);

interface PlaywrightResult {
  totalResults: number;
  currentPage: number;
  totalPages: number;
  resultsOnPage: number;
  rows: string[][];
}

const decodeHtml = async (response: Response) => {
  const contentType = response.headers.get('content-type');
  if (!contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE)) {
    throw new Error(`Content-Type inesperado: ${contentType ?? 'ausente'}.`);
  }

  const charset = contentType.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]?.toLowerCase();
  if (charset !== INPI_HTML_CHARSET) {
    throw new Error(`Charset inesperado: ${charset ?? 'ausente'}.`);
  }

  const html = new TextDecoder(INPI_HTML_CHARSET).decode(await response.arrayBuffer());
  if (!html.trim()) {
    throw new Error('O INPI devolveu HTML vazio.');
  }

  const visibleText = load(html)('body').text().replace(/\s+/g, ' ').trim();
  if (/captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições/i.test(visibleText)) {
    throw new Error('Possível mecanismo de proteção encontrado. Experimento interrompido.');
  }

  return { html, contentType };
};

const requiredValue = (
  value: string | undefined,
  description: string,
  options: { allowEmpty?: boolean } = {},
) => {
  if (value === undefined || (!options.allowEmpty && value === '')) {
    throw new Error(`Valor observado ausente: ${description}.`);
  }

  return value;
};

const playwrightResult = JSON.parse(
  await readFile(PLAYWRIGHT_RESULT_PATH, 'utf8'),
) as PlaywrightResult;

const session = new InpiSession();
await session.ensureAnonymousSession();

// A sessão já abriu este formulário durante sua inicialização. Este GET adicional
// conserva a mesma sessão e permite validar o contrato corrente antes do único POST.
const formResponse = await session.request(INPI_HTTP_URLS.trademarkSearchForm);
if (formResponse.status !== 200) {
  throw new Error(`O formulário de Marca retornou HTTP ${formResponse.status}.`);
}
const { html: formHtml } = await decodeHtml(formResponse);
const $ = load(formHtml);
const forms = $('form').filter((_index, form) => {
  const action = $(form).attr('action');
  const method = $(form).attr('method')?.toUpperCase();
  return (
    method === 'POST' &&
    new URL(action ?? '', INPI_HTTP_URLS.trademarkSearchForm).href ===
      INPI_HTTP_URLS.trademarkSearch
  );
});
if (forms.length !== 1) {
  throw new Error(`Era esperado um formulário de pesquisa; foram encontrados ${forms.length}.`);
}

const form = forms.first();
const searchModeRadios = form.find('input[type="radio"][name="buscaExata"]');
const visibleModeText = form.text().replace(/\s+/g, ' ').trim();
if (
  searchModeRadios.length !== 2 ||
  !/Tipo de Pesquisa:\s*Exata\s+Radical/i.test(visibleModeText) ||
  searchModeRadios.eq(0).attr('value') !== 'sim' ||
  searchModeRadios.eq(1).attr('value') !== 'nao'
) {
  throw new Error('A associação observada dos rádios Exata/Radical mudou.');
}

const action = requiredValue(form.attr('action'), 'action do formulário');
const endpoint = new URL(action, INPI_HTTP_URLS.trademarkSearchForm).href;
const txtInput = form.find('input[name="txt"]');
const classInput = form.find('input[name="classeInter"]');
if (txtInput.length !== 1 || classInput.length !== 1) {
  throw new Error('Os controles txt e classeInter não foram encontrados de forma inequívoca.');
}
const exactParameters = new URLSearchParams({
  buscaExata: requiredValue(searchModeRadios.eq(0).attr('value'), 'buscaExata Exata'),
  txt: txtInput.attr('value') ?? '',
  marca: 'SECTION',
  classeInter: classInput.attr('value') ?? '',
  registerPerPage: requiredValue(
    form.find('select[name="registerPerPage"]').val()?.toString(),
    'registerPerPage',
  ),
  botao: requiredValue(
    form.find('input[type="submit"][name="botao"]').attr('value'),
    'botao',
  ),
  Action: requiredValue(form.find('input[name="Action"]').attr('value'), 'Action'),
  tipoPesquisa: requiredValue(
    form.find('input[name="tipoPesquisa"]').attr('value'),
    'tipoPesquisa',
  ),
});

// Única requisição de pesquisa deste experimento HTTP.
const searchResponse = await session.request(endpoint, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: exactParameters.toString(),
});
if (searchResponse.status !== 200) {
  throw new Error(`A pesquisa Exata retornou HTTP ${searchResponse.status}.`);
}
const { html: resultHtml, contentType } = await decodeHtml(searchResponse);
const parsed = parseTrademarkSearchHtml(resultHtml, {
  mark: 'SECTION',
  mode: 'exact',
});

const playwrightRows: TrademarkSearchResult[] = playwrightResult.rows.map((row) => ({
  processNumber: row[0] ?? '',
  priority: row[1] ?? '',
  mark: row[3] ?? '',
  status: row[5] ?? '',
  holder: row[6] ?? '',
  class: row[7] ?? '',
}));

const comparison = {
  statusMatches: searchResponse.status === 200,
  totalResultsMatches: parsed.totalResults === playwrightResult.totalResults,
  currentPageMatches: parsed.currentPage === playwrightResult.currentPage,
  totalPagesMatches: parsed.totalPages === playwrightResult.totalPages,
  resultsOnPageMatches: parsed.resultsOnPage === playwrightResult.resultsOnPage,
  firstProcessNumbersMatch:
    parsed.results
      .slice(0, 3)
      .map(({ processNumber }) => processNumber)
      .join('|') ===
    playwrightRows
      .slice(0, 3)
      .map(({ processNumber }) => processNumber)
      .join('|'),
  allResultsOnPageMatch:
    JSON.stringify(parsed.results) === JSON.stringify(playwrightRows),
};
const directHttpFullyMatched = Object.values(comparison).every(Boolean);

const result = {
  query: parsed.query,
  endpoint,
  method: 'POST',
  contentType,
  status: searchResponse.status,
  sessionCookieKeptOnlyInMemory: true,
  parameters: Object.fromEntries(exactParameters),
  totalResults: parsed.totalResults,
  currentPage: parsed.currentPage,
  totalPages: parsed.totalPages,
  resultsOnPage: parsed.resultsOnPage,
  results: parsed.results,
  comparisonWithPlaywright: {
    ...comparison,
    directHttpFullyMatched,
  },
};

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(result, null, 2));

if (!directHttpFullyMatched) {
  throw new Error('O resultado HTTP não coincidiu integralmente com o Playwright.');
}
