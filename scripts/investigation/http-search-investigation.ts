import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { load, type CheerioAPI } from 'cheerio';
import { CookieJar } from 'tough-cookie';

const baseUrl = 'https://busca.inpi.gov.br/pePI/';
const loginUrl = new URL('servlet/LoginController', baseUrl).href;
const trademarkEntryUrl = new URL(
  'jsp/marcas/Pesquisa_num_processo.jsp',
  baseUrl,
).href;
const trademarkSearchFormUrl = new URL(
  'jsp/marcas/Pesquisa_classe_basica.jsp',
  baseUrl,
).href;
const artifactsDirectory = resolve('artifacts/investigation');
const outputPath = resolve(artifactsDirectory, 'http-search-result.json');
const playwrightBaselinePath = resolve(
  artifactsDirectory,
  'result-structure.json',
);

interface RedirectObservation {
  status: number;
  method: string;
  from: string;
  to: string;
}

interface FlowObservation {
  step: string;
  method: string;
  url: string;
  status: number;
  contentType: string | null;
  requestHadSessionCookie: boolean;
  responseSetSessionCookie: boolean;
  redirects: RedirectObservation[];
}

interface ParsedResult {
  processNumber: string;
  priority: string;
  mark: string;
  status: string;
  holder: string;
  class: string;
}

interface PlaywrightBaseline {
  navigationStatus: number;
  tables: Array<{
    rows: string[][];
  }>;
}

const cookieJar = new CookieJar();
const flow: FlowObservation[] = [];

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const assertNoProtection = (html: string, step: string) => {
  const pageText = normalizeText(load(html)('body').text());
  const protectionPattern =
    /captcha|acesso negado|acesso bloqueado|bloqueio|rate limit|muitas requisições/i;

  if (protectionPattern.test(pageText)) {
    throw new Error(
      `Possível mecanismo de proteção encontrado durante "${step}". Execução interrompida.`,
    );
  }
};

const charsetFor = (contentType: string | null) => {
  const charset = contentType?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
  return charset ?? 'utf-8';
};

const getSetCookieHeaders = (headers: Headers) => {
  const enhancedHeaders = headers as Headers & {
    getSetCookie?: () => string[];
  };

  if (typeof enhancedHeaders.getSetCookie === 'function') {
    return enhancedHeaders.getSetCookie();
  }

  const combinedHeader = headers.get('set-cookie');
  return combinedHeader ? [combinedHeader] : [];
};

const requestText = async (
  step: string,
  url: string,
  init: { method?: string; headers?: HeadersInit; body?: string } = {},
) => {
  let currentUrl = url;
  let currentMethod = init.method ?? 'GET';
  let currentBody = init.body;
  let currentHeaders = new Headers(init.headers);
  const redirects: RedirectObservation[] = [];

  for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
    const cookieHeader = await cookieJar.getCookieString(currentUrl);
    if (cookieHeader) {
      currentHeaders.set('Cookie', cookieHeader);
    } else {
      currentHeaders.delete('Cookie');
    }

    const requestInit: RequestInit = {
      method: currentMethod,
      headers: currentHeaders,
      redirect: 'manual',
    };
    if (currentBody !== undefined) {
      requestInit.body = currentBody;
    }

    const response = await fetch(currentUrl, requestInit);

    const setCookieHeaders = getSetCookieHeaders(response.headers);
    for (const setCookieHeader of setCookieHeaders) {
      await cookieJar.setCookie(setCookieHeader, currentUrl);
    }

    const location = response.headers.get('location');
    const isRedirect = [301, 302, 303, 307, 308].includes(response.status);

    if (isRedirect && location) {
      const nextUrl = new URL(location, currentUrl).href;
      redirects.push({
        status: response.status,
        method: currentMethod,
        from: currentUrl,
        to: nextUrl,
      });

      await response.arrayBuffer();

      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) &&
          currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        currentHeaders = new Headers();
      }

      currentUrl = nextUrl;
      continue;
    }

    const contentType = response.headers.get('content-type');
    const responseBytes = await response.arrayBuffer();
    const text = new TextDecoder(charsetFor(contentType)).decode(responseBytes);

    flow.push({
      step,
      method: currentMethod,
      url: currentUrl,
      status: response.status,
      contentType,
      requestHadSessionCookie: Boolean(cookieHeader),
      responseSetSessionCookie: setCookieHeaders.length > 0,
      redirects,
    });

    return {
      status: response.status,
      contentType,
      finalUrl: currentUrl,
      text,
    };
  }

  throw new Error(`Mais de cinco redirects durante "${step}". Execução interrompida.`);
};

const requireSuccessfulHtml = (
  response: Awaited<ReturnType<typeof requestText>>,
  step: string,
) => {
  if (response.status !== 200) {
    throw new Error(`${step} retornou HTTP ${response.status}. Execução interrompida.`);
  }

  if (!response.contentType?.toLowerCase().includes('text/html')) {
    throw new Error(
      `${step} retornou Content-Type inesperado: ${response.contentType ?? 'ausente'}.`,
    );
  }

  assertNoProtection(response.text, step);
};

const parseResultSummary = (pageText: string) => {
  const totalResultsMatch = pageText.match(
    /Foram encontrados\s+(\d+)\s+processos que satisfazem à pesquisa/i,
  );
  const pagesMatch = pageText.match(/Mostrando página\s+(\d+)\s+de\s+(\d+)/i);

  if (!totalResultsMatch?.[1] || !pagesMatch?.[1] || !pagesMatch[2]) {
    throw new Error('Resumo de resultados não reconhecido no HTML retornado.');
  }

  return {
    totalResults: Number.parseInt(totalResultsMatch[1], 10),
    currentPage: Number.parseInt(pagesMatch[1], 10),
    totalPages: Number.parseInt(pagesMatch[2], 10),
  };
};

const parseResults = ($: CheerioAPI) => {
  const tables = $('table').toArray();
  const resultTable = tables.find((table) => {
    const firstRowCells = $(table)
      .find('tr')
      .first()
      .children('th, td')
      .toArray()
      .map((cell) => normalizeText($(cell).text()));

    return (
      firstRowCells.includes('Número') &&
      firstRowCells.includes('Prioridade') &&
      firstRowCells.includes('Marca') &&
      firstRowCells.includes('Situação') &&
      firstRowCells.includes('Titular') &&
      firstRowCells.includes('Classe')
    );
  });

  if (!resultTable) {
    throw new Error('Tabela principal de resultados não encontrada no HTML.');
  }

  return $(resultTable)
    .find('tr')
    .toArray()
    .map((row) =>
      $(row)
        .children('th, td')
        .toArray()
        .map((cell) => normalizeText($(cell).text())),
    )
    .filter((cells) => /^\d{9}$/.test(cells[0] ?? '') && cells.length >= 8)
    .map<ParsedResult>((cells) => ({
      processNumber: cells[0] ?? '',
      priority: cells[1] ?? '',
      mark: cells[3] ?? '',
      status: cells[5] ?? '',
      holder: cells[6] ?? '',
      class: cells[7] ?? '',
    }));
};

const parsePlaywrightBaseline = async () => {
  const baseline = JSON.parse(
    await readFile(playwrightBaselinePath, 'utf8'),
  ) as PlaywrightBaseline;
  const allRows = baseline.tables.flatMap((table) => table.rows);
  const summary = parseResultSummary(normalizeText(allRows.flat().join(' ')));
  const resultRows = allRows.filter(
    (cells) => /^\d{9}$/.test(cells[0] ?? '') && cells.length >= 8,
  );
  const results = resultRows.map<ParsedResult>((cells) => ({
    processNumber: cells[0] ?? '',
    priority: cells[1] ?? '',
    mark: cells[3] ?? '',
    status: cells[5] ?? '',
    holder: cells[6] ?? '',
    class: cells[7] ?? '',
  }));

  return {
    httpStatus: baseline.navigationStatus,
    ...summary,
    resultsOnPage: results.length,
    results,
  };
};

await mkdir(artifactsDirectory, { recursive: true });

const homeResponse = await requestText('pepi-home', baseUrl);
requireSuccessfulHtml(homeResponse, 'Entrada do pePI');

const sessionCookies = await cookieJar.getCookies(baseUrl);
if (sessionCookies.length === 0) {
  throw new Error('O pePI não criou cookie de sessão no GET inicial.');
}

const anonymousAccessBody = new URLSearchParams({
  T_Login: '',
  T_Senha: '',
  action: 'login',
  Usuario: '',
}).toString();
const anonymousResponse = await requestText('anonymous-access', loginUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: anonymousAccessBody,
});
requireSuccessfulHtml(anonymousResponse, 'Acesso anônimo');

if (!normalizeText(load(anonymousResponse.text)('body').text()).includes('Consulta Base')) {
  throw new Error('A página esperada após o acesso anônimo não foi reconhecida.');
}

const trademarkEntryResponse = await requestText(
  'trademark-entry',
  trademarkEntryUrl,
);
requireSuccessfulHtml(trademarkEntryResponse, 'Entrada da base de Marcas');

if (load(trademarkEntryResponse.text)('form[name="F_Pesquisa_Num_Processo"]').length !== 1) {
  throw new Error('Formulário observado da base de Marcas não foi encontrado.');
}

const searchFormResponse = await requestText(
  'trademark-search-form',
  trademarkSearchFormUrl,
);
requireSuccessfulHtml(searchFormResponse, 'Formulário de pesquisa de Marca');

const searchFormPage = load(searchFormResponse.text);
const searchForm = searchFormPage('form[name="F_Pesquisa_Classe_Basica"]');
if (searchForm.length !== 1) {
  throw new Error('Formulário básico de Marca não foi encontrado.');
}

const searchAction = searchForm.attr('action');
const searchMethod = searchForm.attr('method')?.toUpperCase();
const searchEndpoint = new URL(searchAction ?? '', trademarkSearchFormUrl).href;
const expectedSearchEndpoint = new URL(
  'servlet/MarcasServletController',
  baseUrl,
).href;

if (searchMethod !== 'POST' || searchEndpoint !== expectedSearchEndpoint) {
  throw new Error(
    `Contrato do formulário divergente: method=${searchMethod ?? 'ausente'}, action=${searchEndpoint}.`,
  );
}

const requiredObservedControls = [
  ['input[name="buscaExata"][value="nao"]', 'modalidade Radical'],
  ['input[name="marca"]', 'nome da Marca'],
  ['input[name="classeInter"]', 'classe de Nice'],
  ['select[name="registerPerPage"] option[value="20"]', 'resultados por página'],
  ['input[name="Action"][value="searchMarca"]', 'ação da pesquisa'],
  [
    'input[name="tipoPesquisa"][value="BY_MARCA_CLASSIF_BASICA"]',
    'tipo da pesquisa',
  ],
] as const;

for (const [selector, description] of requiredObservedControls) {
  if (searchForm.find(selector).length !== 1) {
    throw new Error(`Controle observado ausente ou ambíguo: ${description}.`);
  }
}

const submitValue = searchForm.find('input[name="botao"][type="submit"]').attr('value');
if (!submitValue) {
  throw new Error('Valor do botão de pesquisa não encontrado no formulário observado.');
}

const searchBody = new URLSearchParams({
  buscaExata: 'nao',
  txt: 'Pesquisa Radical',
  marca: 'SECTION',
  classeInter: '',
  registerPerPage: '20',
  botao: submitValue,
  Action: 'searchMarca',
  tipoPesquisa: 'BY_MARCA_CLASSIF_BASICA',
}).toString();

// Única requisição de pesquisa de marca deste experimento.
const searchResponse = await requestText('trademark-search', searchEndpoint, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: searchBody,
});
requireSuccessfulHtml(searchResponse, 'Consulta HTTP de Marca');

const resultContentType = searchResponse.contentType?.toLowerCase() ?? '';
if (!resultContentType.includes('charset=iso-8859-1')) {
  throw new Error(
    `Charset inesperado no resultado: ${searchResponse.contentType ?? 'ausente'}.`,
  );
}

const resultPage = load(searchResponse.text);
const resultText = normalizeText(resultPage('body').text());
const summary = parseResultSummary(resultText);
const results = parseResults(resultPage);
const playwrightBaseline = await parsePlaywrightBaseline();

const comparison = {
  httpStatusMatches: searchResponse.status === playwrightBaseline.httpStatus,
  totalResultsMatches: summary.totalResults === playwrightBaseline.totalResults,
  currentPageMatches: summary.currentPage === playwrightBaseline.currentPage,
  totalPagesMatches: summary.totalPages === playwrightBaseline.totalPages,
  resultsOnPageMatches: results.length === playwrightBaseline.resultsOnPage,
  firstProcessNumbersMatch:
    results
      .slice(0, 3)
      .map((result) => result.processNumber)
      .join('|') ===
    playwrightBaseline.results
      .slice(0, 3)
      .map((result) => result.processNumber)
      .join('|'),
  allResultsOnPageMatch:
    JSON.stringify(results) === JSON.stringify(playwrightBaseline.results),
};

const directHttpFullyMatched = Object.values(comparison).every(Boolean);
const result = {
  query: {
    mark: 'SECTION',
    mode: 'radical',
  },
  httpStatus: searchResponse.status,
  contentType: searchResponse.contentType,
  finalUrl: searchResponse.finalUrl,
  sessionEstablishedOnlyByHttp: true,
  sessionCookieKeptOnlyInMemory: true,
  totalResults: summary.totalResults,
  currentPage: summary.currentPage,
  totalPages: summary.totalPages,
  resultsOnPage: results.length,
  results,
  comparisonWithPlaywright: {
    ...comparison,
    directHttpFullyMatched,
  },
  httpFlow: flow,
  additionalHeadersUsed: [] as string[],
};

await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

console.log(JSON.stringify(result, null, 2));
