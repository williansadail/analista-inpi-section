import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium, type Page, type Request } from '@playwright/test';

const BASE_URL = 'https://busca.inpi.gov.br/pePI/';
const SEARCH_PATH = '/pePI/servlet/MarcasServletController';
const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');

interface FormControlObservation {
  tag: string;
  type?: string;
  name: string;
  value?: string;
  checked?: boolean;
  followingText?: string;
  options?: Array<{ text: string; value: string; selected: boolean }>;
}

interface FormObservation {
  index: number;
  name: string;
  method: string;
  actionUrl: string;
  controls: FormControlObservation[];
}

interface PageObservation {
  title: string;
  url: string;
  visibleText: string;
  forms: FormObservation[];
  links: Array<{ text: string; href: string }>;
  imageMapAreas: Array<{ href: string; alt: string; title: string }>;
}

const describePage = async (page: Page): Promise<PageObservation> =>
  page.evaluate(() => {
    const describeControl = (control: Element): FormControlObservation => {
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
          checked: control.checked,
          followingText:
            control.nextSibling?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        };
      }

      if (control instanceof HTMLSelectElement) {
        return {
          tag: 'select',
          name: control.name,
          value: control.value,
          options: Array.from(control.options).map((option) => ({
            text: option.text.trim(),
            value: option.value,
            selected: option.selected,
          })),
        };
      }

      if (control instanceof HTMLButtonElement) {
        return {
          tag: 'button',
          type: control.type,
          name: control.name,
          value: control.value || control.textContent?.trim() || '',
        };
      }

      return {
        tag: control.tagName.toLowerCase(),
        name: control.getAttribute('name') ?? '',
      };
    };

    return {
      title: document.title,
      url: window.location.href,
      visibleText: document.body.innerText.replace(/\s+/g, ' ').trim(),
      forms: Array.from(document.forms).map((form, index) => ({
        index,
        name: form.getAttribute('name') ?? '',
        method: (form.getAttribute('method') ?? 'GET').toUpperCase(),
        actionUrl: new URL(
          form.getAttribute('action') || window.location.href,
          window.location.href,
        ).href,
        controls: Array.from(form.elements).map(describeControl),
      })),
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map(
        (link) => ({
          text: link.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          href: link.href,
        }),
      ),
      imageMapAreas: Array.from(
        document.querySelectorAll<HTMLAreaElement>('map area[href]'),
      ).map((area) => ({ href: area.href, alt: area.alt, title: area.title })),
    };
  });

const assertNoProtection = (visibleText: string) => {
  if (/captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições/i.test(visibleText)) {
    throw new Error(
      'Possível mecanismo de proteção encontrado. A investigação foi interrompida.',
    );
  }
};

const parametersFromPostData = (postData: string | null) => {
  if (postData === null) {
    throw new Error('A requisição de pesquisa não apresentou corpo POST observável.');
  }

  const parameters = new URLSearchParams(postData);
  return Array.from(parameters.entries()).map(([name, value]) => ({
    name,
    value: /senha|password|token|csrf/i.test(name) ? '[redacted]' : value,
  }));
};

const toParameterRecord = (parameters: Array<{ name: string; value: string }>) =>
  Object.fromEntries(parameters.map(({ name, value }) => [name, value]));

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });

const browser = await chromium.launch({ headless: false });
const observedSearchRequests: Request[] = [];

try {
  const page = await browser.newPage();
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === SEARCH_PATH &&
      request.postData()?.includes('marca=SECTION')
    ) {
      observedSearchRequests.push(request);
    }
  });

  await page.goto(BASE_URL, { waitUntil: 'load', timeout: 30_000 });
  const home = await describePage(page);
  assertNoProtection(home.visibleText);

  const loginForms = home.forms.filter((form) =>
    form.controls.some(
      (control) => control.tag === 'input' && control.type === 'password',
    ),
  );
  if (loginForms.length !== 1 || !/Pesquisa anonimamente/i.test(home.visibleText)) {
    throw new Error('O formulário de acesso anônimo não foi identificado de forma inequívoca.');
  }

  const loginForm = loginForms[0];
  if (!loginForm) {
    throw new Error('O formulário de acesso anônimo observado está ausente.');
  }

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    page.locator('form').nth(loginForm.index).getByRole('button', { name: /Continuar/i }).click(),
  ]);

  const anonymousAccess = await describePage(page);
  assertNoProtection(anonymousAccess.visibleText);
  const trademarkAreas = anonymousAccess.imageMapAreas.filter((area) =>
    new URL(area.href).pathname.includes('/jsp/marcas/'),
  );
  if (trademarkAreas.length !== 1) {
    throw new Error('A área de Marcas não foi identificada de forma inequívoca.');
  }

  const trademarkAreaHref = trademarkAreas[0]?.href;
  if (!trademarkAreaHref) {
    throw new Error('A URL observada da área de Marcas está ausente.');
  }
  await page.goto(trademarkAreaHref, { waitUntil: 'load', timeout: 30_000 });

  const trademarkEntry = await describePage(page);
  assertNoProtection(trademarkEntry.visibleText);
  const markSearchLinks = trademarkEntry.links.filter(
    (link) =>
      link.text === 'Marca' &&
      new URL(link.href).pathname.endsWith('/Pesquisa_classe_basica.jsp'),
  );
  if (markSearchLinks.length !== 1 || !markSearchLinks[0]) {
    throw new Error('O link observado da pesquisa por Marca não é inequívoco.');
  }
  await page.goto(markSearchLinks[0].href, { waitUntil: 'load', timeout: 30_000 });

  const searchPage = await describePage(page);
  assertNoProtection(searchPage.visibleText);
  await writeFile(
    resolve(ARTIFACTS_DIRECTORY, 'exact-search-form.json'),
    `${JSON.stringify(searchPage, null, 2)}\n`,
    'utf8',
  );
  const candidateForms = searchPage.forms.filter(
    (form) =>
      form.method === 'POST' && new URL(form.actionUrl).pathname === SEARCH_PATH,
  );
  if (candidateForms.length !== 1) {
    throw new Error('O formulário POST de pesquisa de Marca não foi identificado de forma inequívoca.');
  }

  const searchForm = candidateForms[0];
  if (!searchForm) {
    throw new Error('O formulário de pesquisa observado está ausente.');
  }

  const searchModeControls = searchForm.controls.filter(
    (control) =>
      control.tag === 'input' &&
      control.type === 'radio' &&
      control.name === 'buscaExata',
  );
  const markInputs = searchForm.controls.filter(
    (control) => control.tag === 'input' && control.type === 'text' && control.name === 'marca',
  );
  const exactControl = searchModeControls[0];
  const radicalControl = searchModeControls[1];
  const modeAssociationWasObserved =
    /Tipo de Pesquisa:\s*Exata\s+Radical/i.test(searchPage.visibleText) &&
    searchModeControls.length === 2 &&
    exactControl?.value === 'sim' &&
    exactControl.checked === true &&
    radicalControl?.value === 'nao';

  if (!modeAssociationWasObserved || markInputs.length !== 1) {
    throw new Error(
      `Os controles visuais Exata e Marca não foram identificados de forma inequívoca ` +
        `(modos=${searchModeControls.length}, Marca=${markInputs.length}).`,
    );
  }

  if (!exactControl?.name || exactControl.value === undefined) {
    throw new Error('O controle Exata observado não possui nome e valor utilizáveis.');
  }

  const searchFormLocator = page.locator('form').nth(searchForm.index);
  const exactLocator = searchFormLocator.locator(
    `input[type="radio"][name="${exactControl.name}"][value="${exactControl.value}"]`,
  );
  await exactLocator.check();
  await searchFormLocator.locator('input[name="marca"]').fill('SECTION');

  const preSubmitFormData = await searchFormLocator.evaluate((form) =>
    Array.from(new FormData(form as HTMLFormElement).entries()).map(([name, value]) => ({
      name,
      value: String(value),
    })),
  );
  const selectedExactControl = await exactLocator.evaluate((input: HTMLInputElement) => ({
    name: input.name,
    value: input.value,
    checked: input.checked,
    followingText: input.nextSibling?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  }));

  await page.screenshot({
    path: resolve(ARTIFACTS_DIRECTORY, 'exact-search-form.png'),
    fullPage: true,
  });

  const searchRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      new URL(request.url()).pathname === SEARCH_PATH &&
      request.postData()?.includes('marca=SECTION') === true,
    { timeout: 30_000 },
  );
  const navigationPromise = page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 });
  await searchFormLocator.getByRole('button', { name: /pesquisar/i }).click();
  const [searchRequest, navigationResponse] = await Promise.all([
    searchRequestPromise,
    navigationPromise,
  ]);

  const resultPage = await describePage(page);
  await page.screenshot({
    path: resolve(ARTIFACTS_DIRECTORY, 'exact-search-results.png'),
    fullPage: true,
  });
  assertNoProtection(resultPage.visibleText);

  if (observedSearchRequests.length !== 1) {
    throw new Error(
      `Era esperada uma única consulta SECTION; foram observadas ${observedSearchRequests.length}.`,
    );
  }

  const response = await searchRequest.response();
  const requestHeaders = await searchRequest.allHeaders();
  const responseHeaders = response ? await response.allHeaders() : {};
  const exactParameters = parametersFromPostData(searchRequest.postData());
  const exactParameterRecord = toParameterRecord(exactParameters);

  const radicalBaseline = {
    buscaExata: 'nao',
    txt: 'Pesquisa Radical',
    marca: 'SECTION',
    classeInter: '',
    registerPerPage: '20',
    Action: 'searchMarca',
    tipoPesquisa: 'BY_MARCA_CLASSIF_BASICA',
  };
  const parameterNames = new Set([
    ...Object.keys(radicalBaseline),
    ...Object.keys(exactParameterRecord),
  ]);
  const differencesFromRadical = Array.from(parameterNames)
    .map((name) => ({
      name,
      radical: radicalBaseline[name as keyof typeof radicalBaseline] ?? null,
      exact: exactParameterRecord[name] ?? null,
    }))
    .filter(({ radical, exact }) => radical !== exact);

  const resultStructure = await page.evaluate(() => {
    const text = document.body.innerText.replace(/\s+/g, ' ').trim();
    const totalMatch = text.match(/Foram encontrados\s+(\d+)\s+processos/i);
    const paginationMatch = text.match(/Mostrando página\s+(\d+)\s+de\s+(\d+)/i);
    const tables = Array.from(document.querySelectorAll('table')).map((table, index) => ({
      index,
      rows: Array.from(table.rows)
        .filter((row) => row.getClientRects().length > 0)
        .map((row) =>
          Array.from(row.cells).map((cell) => cell.innerText.replace(/\s+/g, ' ').trim()),
        ),
    }));
    const resultTable = tables.find(({ rows }) => {
      const header = rows[0] ?? [];
      return ['Número', 'Prioridade', 'Marca', 'Situação', 'Titular', 'Classe'].every(
        (requiredHeader) => header.includes(requiredHeader),
      );
    });
    const rows = resultTable?.rows.slice(1).filter((row) => /^\d{9}$/.test(row[0] ?? '')) ?? [];

    return {
      title: document.title,
      url: window.location.href,
      totalResults: totalMatch?.[1] ? Number.parseInt(totalMatch[1], 10) : null,
      currentPage: paginationMatch?.[1] ? Number.parseInt(paginationMatch[1], 10) : null,
      totalPages: paginationMatch?.[2] ? Number.parseInt(paginationMatch[2], 10) : null,
      resultsOnPage: rows.length,
      resultTableIndex: resultTable?.index ?? null,
      resultTableHeaders: resultTable?.rows[0] ?? [],
      rows,
      tables,
    };
  });

  if (
    resultStructure.totalResults === null ||
    resultStructure.currentPage === null ||
    resultStructure.totalPages === null ||
    resultStructure.resultTableIndex === null ||
    resultStructure.resultsOnPage === 0
  ) {
    throw new Error('A estrutura esperada da tela de resultados exatos não foi encontrada.');
  }

  const networkEvidence = {
    endpoint: searchRequest.url(),
    method: searchRequest.method(),
    resourceType: searchRequest.resourceType(),
    contentType: requestHeaders['content-type'] ?? null,
    requestHadSessionCookie: Boolean(requestHeaders.cookie),
    status: response?.status() ?? navigationResponse?.status() ?? null,
    responseContentType: responseHeaders['content-type'] ?? null,
    responseSetCookiePresent: Boolean(responseHeaders['set-cookie']),
    parameters: exactParameters,
    preSubmitFormData,
    selectedExactControl,
    modeAssociationEvidence: {
      visibleOrder: 'Exata, Radical',
      radioControlsInDomOrder: searchModeControls,
    },
    differencesFromRadical,
    requestedFields: {
      buscaExata: exactParameterRecord.buscaExata ?? null,
      txt: exactParameterRecord.txt ?? null,
      tipoPesquisa: exactParameterRecord.tipoPesquisa ?? null,
    },
  };

  await writeFile(
    resolve(ARTIFACTS_DIRECTORY, 'exact-search-network.json'),
    `${JSON.stringify(networkEvidence, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    resolve(ARTIFACTS_DIRECTORY, 'exact-search-result.json'),
    `${JSON.stringify(resultStructure, null, 2)}\n`,
    'utf8',
  );

  console.log(JSON.stringify({ networkEvidence, resultStructure }, null, 2));
} finally {
  await browser.close();
}
