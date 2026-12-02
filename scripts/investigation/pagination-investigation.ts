import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium, type Page, type Request } from '@playwright/test';

const BASE_URL = 'https://busca.inpi.gov.br/pePI/';
const SEARCH_PATH = '/pePI/servlet/MarcasServletController';
const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');

interface ControlObservation {
  tag: string;
  type: string;
  name: string;
  value: string;
  checked: boolean | null;
}

interface FormObservation {
  index: number;
  name: string;
  method: string;
  actionUrl: string;
  controls: ControlObservation[];
}

interface PageObservation {
  title: string;
  url: string;
  visibleText: string;
  totalResults: number | null;
  currentPage: number | null;
  totalPages: number | null;
  resultsOnPage: number;
  rows: string[][];
  headers: string[];
  links: Array<{ text: string; href: string }>;
  forms: FormObservation[];
}

const assertNoProtection = (visibleText: string) => {
  if (/captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições/i.test(visibleText)) {
    throw new Error(
      'Possível mecanismo de proteção encontrado. A investigação foi interrompida.',
    );
  }
};

const observePage = async (page: Page): Promise<PageObservation> =>
  page.evaluate(() => {
    const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
    const visibleText = normalize(document.body.innerText);
    const totalMatch = visibleText.match(/Foram encontrados\s+(\d+)\s+processos/i);
    const paginationMatch = visibleText.match(/Mostrando página\s+(\d+)\s+de\s+(\d+)/i);
    const tables = Array.from(document.querySelectorAll('table')).map((table) =>
      Array.from(table.rows)
        .filter((row) => row.getClientRects().length > 0)
        .map((row) => Array.from(row.cells).map((cell) => normalize(cell.innerText))),
    );
    const resultTable = tables.find((rows) => {
      const headers = rows[0] ?? [];
      return ['Número', 'Prioridade', 'Marca', 'Situação', 'Titular', 'Classe'].every(
        (header) => headers.includes(header),
      );
    });
    const rows =
      resultTable?.slice(1).filter((row) => /^\d{9}$/.test(row[0] ?? '')) ?? [];

    return {
      title: document.title,
      url: window.location.href,
      visibleText,
      totalResults: totalMatch?.[1] ? Number.parseInt(totalMatch[1], 10) : null,
      currentPage: paginationMatch?.[1]
        ? Number.parseInt(paginationMatch[1], 10)
        : null,
      totalPages: paginationMatch?.[2]
        ? Number.parseInt(paginationMatch[2], 10)
        : null,
      resultsOnPage: rows.length,
      rows,
      headers: resultTable?.[0] ?? [],
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map(
        (link) => ({ text: normalize(link.innerText), href: link.href }),
      ),
      forms: Array.from(document.forms).map((form, index) => ({
        index,
        name: form.getAttribute('name') ?? '',
        method: (form.getAttribute('method') ?? 'GET').toUpperCase(),
        actionUrl: new URL(
          form.getAttribute('action') || window.location.href,
          window.location.href,
        ).href,
        controls: Array.from(form.elements).map((control) => {
          if (control instanceof HTMLInputElement) {
            return {
              tag: 'input',
              type: control.type,
              name: control.name,
              value:
                control.type === 'password' || /senha|password|token|csrf/i.test(control.name)
                  ? control.value
                    ? '[redacted]'
                    : ''
                  : control.value,
              checked: ['radio', 'checkbox'].includes(control.type)
                ? control.checked
                : null,
            };
          }

          if (control instanceof HTMLSelectElement) {
            return {
              tag: 'select',
              type: 'select-one',
              name: control.name,
              value: control.value,
              checked: null,
            };
          }

          return {
            tag: control.tagName.toLowerCase(),
            type: '',
            name: control.getAttribute('name') ?? '',
            value: '',
            checked: null,
          };
        }),
      })),
    };
  });

const navigationEvidence = async (request: Request, fallbackStatus: number | null) => {
  const response = await request.response();
  const requestHeaders = await request.allHeaders();
  const responseHeaders = response ? await response.allHeaders() : {};
  const requestUrl = new URL(request.url());

  return {
    endpoint: `${requestUrl.origin}${requestUrl.pathname}`,
    url: request.url(),
    method: request.method(),
    resourceType: request.resourceType(),
    contentType: requestHeaders['content-type'] ?? null,
    postData: request.postData(),
    queryParameters: Array.from(requestUrl.searchParams.entries()).map(
      ([name, value]) => ({ name, value }),
    ),
    requestHadSessionCookie: Boolean(requestHeaders.cookie),
    status: response?.status() ?? fallbackStatus,
    responseContentType: responseHeaders['content-type'] ?? null,
    responseSetCookiePresent: Boolean(responseHeaders['set-cookie']),
  };
};

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
const browser = await chromium.launch({ headless: false });

try {
  const page = await browser.newPage();
  await page.goto(BASE_URL, { waitUntil: 'load', timeout: 30_000 });
  const homeText = await page.locator('body').innerText();
  assertNoProtection(homeText);

  const loginForms = await page.locator('form').evaluateAll((forms) =>
    forms
      .map((form, index) => ({
        index,
        hasPassword: Boolean(form.querySelector('input[type="password"]')),
        text: form.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      }))
      .filter(({ hasPassword }) => hasPassword),
  );
  if (loginForms.length !== 1 || !/Pesquisa anonimamente/i.test(homeText)) {
    throw new Error('O formulário de acesso anônimo não foi identificado de forma inequívoca.');
  }
  const loginForm = loginForms[0];
  if (!loginForm) {
    throw new Error('O formulário anônimo observado está ausente.');
  }
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    page.locator('form').nth(loginForm.index).getByRole('button', { name: /Continuar/i }).click(),
  ]);

  const trademarkAreas = await page.locator('map area[href]').evaluateAll((areas) =>
    areas
      .map((area) => (area as HTMLAreaElement).href)
      .filter((href) => new URL(href).pathname.includes('/jsp/marcas/')),
  );
  if (trademarkAreas.length !== 1 || !trademarkAreas[0]) {
    throw new Error('A área de Marcas não foi identificada de forma inequívoca.');
  }
  await page.goto(trademarkAreas[0], { waitUntil: 'load', timeout: 30_000 });

  const markSearchLinks = await page.locator('a[href]').evaluateAll((links) =>
    links
      .map((link) => ({
        text: link.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        href: (link as HTMLAnchorElement).href,
      }))
      .filter(
        ({ text, href }) =>
          text === 'Marca' && new URL(href).pathname.endsWith('/Pesquisa_classe_basica.jsp'),
      ),
  );
  if (markSearchLinks.length !== 1 || !markSearchLinks[0]) {
    throw new Error('O link da pesquisa por Marca não foi identificado de forma inequívoca.');
  }
  await page.goto(markSearchLinks[0].href, { waitUntil: 'load', timeout: 30_000 });

  const searchFormObservation = await observePage(page);
  const candidateForms = searchFormObservation.forms.filter(
    (form) =>
      form.method === 'POST' && new URL(form.actionUrl).pathname === SEARCH_PATH,
  );
  if (candidateForms.length !== 1 || !candidateForms[0]) {
    throw new Error('O formulário POST de Marca não foi identificado de forma inequívoca.');
  }
  const searchForm = candidateForms[0];
  const modeRadios = searchForm.controls.filter(
    (control) =>
      control.tag === 'input' &&
      control.type === 'radio' &&
      control.name === 'buscaExata',
  );
  const markInputs = searchForm.controls.filter(
    (control) =>
      control.tag === 'input' && control.type === 'text' && control.name === 'marca',
  );
  const modeOrderIsObserved =
    /Tipo de Pesquisa:\s*Exata\s+Radical/i.test(searchFormObservation.visibleText) &&
    modeRadios.length === 2 &&
    modeRadios[0]?.value === 'sim' &&
    modeRadios[1]?.value === 'nao' &&
    markInputs.length === 1;
  if (!modeOrderIsObserved) {
    throw new Error('A associação observada entre Exata, Radical e seus rádios mudou.');
  }

  const formLocator = page.locator('form').nth(searchForm.index);
  await formLocator.locator('input[name="buscaExata"][value="nao"]').check();
  await formLocator.locator('input[name="marca"]').fill('SECTION');

  const searchRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      new URL(request.url()).pathname === SEARCH_PATH &&
      request.postData()?.includes('marca=SECTION') === true,
    { timeout: 30_000 },
  );
  const firstNavigationPromise = page.waitForNavigation({
    waitUntil: 'load',
    timeout: 30_000,
  });
  await formLocator.getByRole('button', { name: /pesquisar/i }).click();
  const [searchRequest, firstNavigationResponse] = await Promise.all([
    searchRequestPromise,
    firstNavigationPromise,
  ]);

  const page1 = await observePage(page);
  assertNoProtection(page1.visibleText);
  await page.screenshot({
    path: resolve(ARTIFACTS_DIRECTORY, 'pagination-page-1.png'),
    fullPage: true,
  });
  if (
    page1.currentPage !== 1 ||
    page1.totalPages === null ||
    page1.totalPages < 2 ||
    page1.totalResults === null ||
    page1.resultsOnPage === 0
  ) {
    throw new Error('A primeira página não apresentou paginação compatível com a investigação.');
  }

  const page2Links = page1.links.filter((link) => link.text === '2');
  if (page2Links.length !== 1 || !page2Links[0]) {
    throw new Error(`O link visual da página 2 não é inequívoco (${page2Links.length}).`);
  }
  const observedPage2Link = page2Links[0];
  const observedPage2Url = new URL(observedPage2Link.href);

  const page2RequestPromise = page.waitForRequest(
    (request) => request.isNavigationRequest() && request.url() === observedPage2Link.href,
    { timeout: 30_000 },
  );
  const secondNavigationPromise = page.waitForNavigation({
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.getByRole('link', { name: '2', exact: true }).click();
  const [page2Request, secondNavigationResponse] = await Promise.all([
    page2RequestPromise,
    secondNavigationPromise,
  ]);

  const page2 = await observePage(page);
  assertNoProtection(page2.visibleText);
  await page.screenshot({
    path: resolve(ARTIFACTS_DIRECTORY, 'pagination-page-2.png'),
    fullPage: true,
  });
  if (
    page2.currentPage !== 2 ||
    page2.totalPages !== page1.totalPages ||
    page2.totalResults !== page1.totalResults ||
    page2.resultsOnPage === 0
  ) {
    throw new Error('A segunda página não corresponde à sequência observada na página 1.');
  }

  const processNumbers = [...page1.rows, ...page2.rows].map((row) => row[0] ?? '');
  const duplicateProcessNumbers = processNumbers.filter(
    (processNumber, index) => processNumbers.indexOf(processNumber) !== index,
  );
  if (duplicateProcessNumbers.length > 0) {
    throw new Error(
      `Processos duplicados entre as páginas: ${[...new Set(duplicateProcessNumbers)].join(', ')}.`,
    );
  }
  if (processNumbers.length !== page1.totalResults) {
    throw new Error(
      `As duas páginas exibiram ${processNumbers.length} linhas para total ${page1.totalResults}.`,
    );
  }

  const result = {
    query: { mark: 'SECTION', mode: 'radical' },
    firstPageRequest: await navigationEvidence(
      searchRequest,
      firstNavigationResponse?.status() ?? null,
    ),
    observedPage2Link: {
      text: observedPage2Link.text,
      href: observedPage2Link.href,
      endpoint: `${observedPage2Url.origin}${observedPage2Url.pathname}`,
      queryParameters: Array.from(observedPage2Url.searchParams.entries()).map(
        ([name, value]) => ({ name, value }),
      ),
    },
    page1,
    page2Request: await navigationEvidence(
      page2Request,
      secondNavigationResponse?.status() ?? null,
    ),
    page2,
    consolidated: {
      totalResults: page1.totalResults,
      results: processNumbers.length,
      uniqueProcessNumbers: new Set(processNumbers).size,
      duplicateProcessNumbers: [...new Set(duplicateProcessNumbers)],
      firstProcessNumbers: processNumbers.slice(0, 3),
      lastProcessNumbers: processNumbers.slice(-3),
    },
  };

  await writeFile(
    resolve(ARTIFACTS_DIRECTORY, 'pagination-playwright.json'),
    `${JSON.stringify(result, null, 2)}\n`,
    'utf8',
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
