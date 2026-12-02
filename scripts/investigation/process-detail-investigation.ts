import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium, type Page, type Request } from '@playwright/test';

const BASE_URL = 'https://busca.inpi.gov.br/pePI/';
const SEARCH_PATH = '/pePI/servlet/MarcasServletController';
const PROCESS_NUMBER = '816271577';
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

interface NetworkEntry {
  method: string;
  url: string;
  resourceType: string;
  queryParameters: Array<{ name: string; value: string }>;
  postParameters: Array<{ name: string; value: string }> | null;
  requestContentType: string | null;
  requestHadSessionCookie: boolean;
  redirectedFrom: string | null;
  status: number | null;
  responseContentType: string | null;
  responseSetCookiePresent: boolean;
}

const sanitizeValue = (name: string, value: string) =>
  /senha|password|token|csrf|session/i.test(name) ? '[redacted]' : value;

const parametersFrom = (data: string | null) => {
  if (data === null) {
    return null;
  }

  return Array.from(new URLSearchParams(data).entries()).map(([name, value]) => ({
    name,
    value: sanitizeValue(name, value),
  }));
};

const sanitizeUrl = (rawUrl: string) => {
  const url = new URL(rawUrl);
  for (const name of [...url.searchParams.keys()]) {
    if (/senha|password|token|csrf|session/i.test(name)) {
      url.searchParams.set(name, '[redacted]');
    }
  }
  return url.href;
};

const assertNoProtection = (visibleText: string) => {
  if (/captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições/i.test(visibleText)) {
    throw new Error(
      'Possível mecanismo de proteção encontrado. A investigação foi interrompida.',
    );
  }
};

const observeForms = async (page: Page): Promise<FormObservation[]> =>
  page.locator('form').evaluateAll((forms) =>
    forms.map((formElement, index) => {
      const form = formElement as HTMLFormElement;
      return {
        index,
        name: form.getAttribute('name') ?? '',
        method: (form.getAttribute('method') ?? 'GET').toUpperCase(),
        actionUrl: new URL(
          form.getAttribute('action') || window.location.href,
          window.location.href,
        ).href,
        controls: Array.from(form.elements).map((control) => {
        if (control instanceof HTMLInputElement) {
          const sensitive =
            control.type === 'password' ||
            /senha|password|token|csrf|session/i.test(control.name);
          return {
            tag: 'input',
            type: control.type,
            name: control.name,
            value: sensitive && control.value ? '[redacted]' : control.value,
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
      };
    }),
  );

const observeDetailPage = async (page: Page) =>
  page.evaluate(() => {
    const normalize = (value: string | null | undefined) =>
      (value ?? '').replace(/\s+/g, ' ').trim();
    const describeLink = (link: HTMLAnchorElement) => ({
      text: normalize(link.innerText),
      href: link.href,
      target: link.target,
      onclick: link.getAttribute('onclick'),
    });

    return {
      title: document.title,
      url: window.location.href,
      lang: document.documentElement.lang,
      declaredCharsets: Array.from(document.querySelectorAll('meta[charset]')).map(
        (meta) => meta.getAttribute('charset') ?? '',
      ),
      visibleText: normalize(document.body.innerText),
      headings: Array.from(
        document.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4, h5, h6'),
      ).map((heading) => ({
        level: Number.parseInt(heading.tagName.slice(1), 10),
        text: normalize(heading.innerText),
      })),
      labels: Array.from(document.querySelectorAll('label')).map((label) => ({
        text: normalize(label.textContent),
        htmlFor: (label as HTMLLabelElement).htmlFor,
      })),
      emphasizedTexts: Array.from(document.querySelectorAll('strong, b'))
        .map((element) => normalize(element.textContent))
        .filter(Boolean),
      tables: Array.from(document.querySelectorAll('table')).map((table, tableIndex) => ({
        tableIndex,
        caption: normalize(table.caption?.innerText),
        className: table.className,
        id: table.id,
        rowCount: table.rows.length,
        rows: Array.from(table.rows).map((row, rowIndex) => ({
          rowIndex,
          className: row.className,
          cells: Array.from(row.cells).map((cell, cellIndex) => ({
            cellIndex,
            tag: cell.tagName.toLowerCase(),
            text: normalize(cell.innerText),
            colSpan: cell.colSpan,
            rowSpan: cell.rowSpan,
            className: cell.className,
            links: Array.from(cell.querySelectorAll<HTMLAnchorElement>('a[href]')).map(
              describeLink,
            ),
            images: Array.from(cell.querySelectorAll<HTMLImageElement>('img')).map(
              (image) => ({
                alt: image.alt,
                title: image.title,
                src: image.src,
              }),
            ),
          })),
        })),
      })),
      lists: Array.from(document.querySelectorAll('ul, ol, dl')).map((list, index) => ({
        index,
        tag: list.tagName.toLowerCase(),
        text: normalize((list as HTMLElement).innerText),
        items: Array.from(list.querySelectorAll(':scope > li, :scope > dt, :scope > dd')).map(
          (item) => ({ tag: item.tagName.toLowerCase(), text: normalize(item.textContent) }),
        ),
      })),
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map(
        describeLink,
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
            const sensitive =
              control.type === 'password' ||
              /senha|password|token|csrf|session/i.test(control.name);
            return {
              tag: 'input',
              type: control.type,
              name: control.name,
              value: sensitive && control.value ? '[redacted]' : control.value,
            };
          }
          return {
            tag: control.tagName.toLowerCase(),
            type: '',
            name: control.getAttribute('name') ?? '',
            value: '',
          };
        }),
      })),
      frames: Array.from(document.querySelectorAll('iframe, frame')).map((frame) => ({
        tag: frame.tagName.toLowerCase(),
        name: frame.getAttribute('name') ?? '',
        src: (frame as HTMLIFrameElement).src,
      })),
    };
  });

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
const browser = await chromium.launch({ headless: false });

try {
  const page = await browser.newPage();
  await page.goto(BASE_URL, { waitUntil: 'load', timeout: 30_000 });
  const homeText = await page.locator('body').innerText();
  assertNoProtection(homeText);

  const loginForms = (await observeForms(page)).filter((form) =>
    form.controls.some((control) => control.type === 'password'),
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

  const searchForms = (await observeForms(page)).filter(
    (form) =>
      form.method === 'POST' && new URL(form.actionUrl).pathname === SEARCH_PATH,
  );
  if (searchForms.length !== 1 || !searchForms[0]) {
    throw new Error('O formulário de pesquisa de Marca não foi identificado de forma inequívoca.');
  }
  const searchForm = searchForms[0];
  const modeRadios = searchForm.controls.filter(
    (control) => control.type === 'radio' && control.name === 'buscaExata',
  );
  const formText = await page.locator('form').nth(searchForm.index).innerText();
  if (
    !/Tipo de Pesquisa:\s*Exata\s+Radical/i.test(formText) ||
    modeRadios.length !== 2 ||
    modeRadios[0]?.value !== 'sim' ||
    modeRadios[1]?.value !== 'nao'
  ) {
    throw new Error('A associação observada dos modos Exata e Radical mudou.');
  }

  const formLocator = page.locator('form').nth(searchForm.index);
  await formLocator.locator('input[name="buscaExata"][value="nao"]').check();
  await formLocator.locator('input[name="marca"]').fill('SECTION');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    formLocator.getByRole('button', { name: /pesquisar/i }).click(),
  ]);

  const resultsText = await page.locator('body').innerText();
  assertNoProtection(resultsText);
  const processLinks = await page.locator('a[href]').evaluateAll(
    (links, selectedProcessNumber) =>
      links
        .map((link) => ({
          text: link.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          href: (link as HTMLAnchorElement).href,
          target: (link as HTMLAnchorElement).target,
          onclick: link.getAttribute('onclick'),
        }))
        .filter(({ text }) => text === selectedProcessNumber),
    PROCESS_NUMBER,
  );
  if (processLinks.length !== 1 || !processLinks[0]) {
    throw new Error(
      `O link do processo ${PROCESS_NUMBER} não foi identificado de forma inequívoca.`,
    );
  }
  const processLink = processLinks[0];
  const processUrl = new URL(processLink.href);
  const observedLink = {
    ...processLink,
    href: sanitizeUrl(processLink.href),
    endpoint: `${processUrl.origin}${processUrl.pathname}`,
    queryParameters: Array.from(processUrl.searchParams.entries()).map(
      ([name, value]) => ({ name, value: sanitizeValue(name, value) }),
    ),
  };

  const networkEntries: NetworkEntry[] = [];
  const requestEntries = new Map<Request, NetworkEntry>();
  const pendingMetadata = new Set<Promise<void>>();
  const captureRequest = (request: Request) => {
    if (
      !request.url().startsWith('https://busca.inpi.gov.br/') ||
      !['document', 'xhr', 'fetch', 'image'].includes(request.resourceType())
    ) {
      return;
    }

    const requestUrl = new URL(request.url());
    const entry: NetworkEntry = {
      method: request.method(),
      url: sanitizeUrl(request.url()),
      resourceType: request.resourceType(),
      queryParameters: Array.from(requestUrl.searchParams.entries()).map(
        ([name, value]) => ({ name, value: sanitizeValue(name, value) }),
      ),
      postParameters: parametersFrom(request.postData()),
      requestContentType: request.headers()['content-type'] ?? null,
      requestHadSessionCookie: false,
      redirectedFrom: request.redirectedFrom()
        ? sanitizeUrl(request.redirectedFrom()?.url() ?? '')
        : null,
      status: null,
      responseContentType: null,
      responseSetCookiePresent: false,
    };
    networkEntries.push(entry);
    requestEntries.set(request, entry);

    const metadata = request
      .allHeaders()
      .then((headers) => {
        entry.requestContentType = headers['content-type'] ?? entry.requestContentType;
        entry.requestHadSessionCookie = Boolean(headers.cookie);
      })
      .finally(() => pendingMetadata.delete(metadata));
    pendingMetadata.add(metadata);
  };
  const captureResponse = (response: Awaited<ReturnType<Request['response']>>) => {
    if (!response) {
      return;
    }
    const entry = requestEntries.get(response.request());
    if (!entry) {
      return;
    }
    entry.status = response.status();
    entry.responseContentType = response.headers()['content-type'] ?? null;

    const metadata = response
      .allHeaders()
      .then((headers) => {
        entry.responseContentType = headers['content-type'] ?? entry.responseContentType;
        entry.responseSetCookiePresent = Boolean(headers['set-cookie']);
      })
      .finally(() => pendingMetadata.delete(metadata));
    pendingMetadata.add(metadata);
  };
  page.on('request', captureRequest);
  page.on('response', captureResponse);

  const detailRequestPromise = page.waitForRequest(
    (request) => request.isNavigationRequest() && request.url() === processLink.href,
    { timeout: 30_000 },
  );
  const detailNavigationPromise = page.waitForNavigation({
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.getByRole('link', { name: PROCESS_NUMBER, exact: true }).click();
  const [detailRequest, detailNavigationResponse] = await Promise.all([
    detailRequestPromise,
    detailNavigationPromise,
  ]);

  const detailVisibleText = await page.locator('body').innerText();
  assertNoProtection(detailVisibleText);
  if (!detailVisibleText.includes(PROCESS_NUMBER)) {
    throw new Error(`A página de detalhe não contém o processo ${PROCESS_NUMBER}.`);
  }

  const detail = await observeDetailPage(page);
  const protectionMechanisms = detail.frames
    .filter((frame) => /recaptcha/i.test(frame.src))
    .map((frame) => ({
      type: 'reCAPTCHA iframe',
      host: new URL(frame.src).host,
      interactionAttempted: false,
    }));
  await page.screenshot({
    path: resolve(ARTIFACTS_DIRECTORY, 'process-detail.png'),
    fullPage: true,
  });
  await Promise.allSettled([...pendingMetadata]);
  page.off('request', captureRequest);
  page.off('response', captureResponse);

  const detailRequestEntry = requestEntries.get(detailRequest);
  if (!detailRequestEntry) {
    throw new Error('A requisição principal do detalhe não foi capturada.');
  }
  detailRequestEntry.status ??= detailNavigationResponse?.status() ?? null;

  const result = {
    selectedProcessNumber: PROCESS_NUMBER,
    searchWasRequiredToObserveCurrentLink: true,
    observedLink,
    detailRequest: detailRequestEntry,
    redirects: networkEntries
      .filter((entry) => entry.redirectedFrom !== null)
      .map((entry) => ({ from: entry.redirectedFrom, to: entry.url, method: entry.method })),
    relevantNetwork: networkEntries,
    securityStop: {
      triggered: protectionMechanisms.length > 0,
      mechanisms: protectionMechanisms,
      reason:
        protectionMechanisms.length > 0
          ? 'A reprodução por HTTP não deve ser iniciada sem nova autorização.'
          : null,
    },
    detail,
  };

  await writeFile(
    resolve(ARTIFACTS_DIRECTORY, 'process-detail-playwright.json'),
    `${JSON.stringify(result, null, 2)}\n`,
    'utf8',
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
