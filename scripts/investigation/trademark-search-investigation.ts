import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { chromium, type Page, type Request } from '@playwright/test';

const baseUrl = 'https://busca.inpi.gov.br/pePI/';
const artifactsDirectory = resolve('artifacts/investigation');

interface NetworkEntry {
  method: string;
  url: string;
  resourceType: string;
  requestContentType: string | null;
  postData: string | null;
  requestCookiePresent: boolean;
  status: number | null;
  responseContentType: string | null;
  responseSetCookiePresent: boolean;
}

const sanitizePostData = (postData: string | null) => {
  if (!postData) {
    return null;
  }

  const parameters = new URLSearchParams(postData);
  for (const name of [...parameters.keys()]) {
    if (/senha|password|token|csrf/i.test(name)) {
      parameters.set(name, '[redacted]');
    }
  }

  return parameters.toString();
};

const describePage = async (page: Page, stage: string) => {
  const description = await page.evaluate((currentStage) => {
    const redactValue = (name: string, type: string, value: string) => {
      if (type === 'password' || /csrf|token|senha|password/i.test(name)) {
        return value ? '[redacted]' : '';
      }

      return value;
    };

    const describeControl = (control: Element) => {
      if (control instanceof HTMLInputElement) {
        return {
          tag: 'input',
          type: control.type,
          name: control.name,
          id: control.id,
          value: redactValue(control.name, control.type, control.value),
          checked: control.checked,
          labels: Array.from(control.labels ?? []).map(
            (label) => label.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          ),
          followingText: control.nextSibling?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        };
      }

      if (control instanceof HTMLSelectElement) {
        return {
          tag: 'select',
          name: control.name,
          id: control.id,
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
          id: control.id,
          value: control.value,
          text: control.textContent?.trim() ?? '',
        };
      }

      return {
        tag: control.tagName.toLowerCase(),
        name: control.getAttribute('name') ?? '',
        id: control.id,
      };
    };

    return {
      stage: currentStage,
      title: document.title,
      url: window.location.href,
      forms: Array.from(document.forms).map((form, index) => {
        const actionAttribute = form.getAttribute('action') ?? '';

        return {
          index,
          id: form.id,
          name: form.getAttribute('name') ?? '',
          actionAttribute,
          actionUrl: new URL(actionAttribute || window.location.href, window.location.href)
            .href,
          method: (form.getAttribute('method') ?? 'GET').toUpperCase(),
          controls: Array.from(form.elements).map(describeControl),
        };
      }),
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map(
        (link) => ({
          text: link.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          href: link.href,
        }),
      ),
      imageMapAreas: Array.from(
        document.querySelectorAll<HTMLAreaElement>('map area[href]'),
      ).map((area) => ({
        alt: area.alt,
        title: area.title,
        href: area.href,
        shape: area.shape,
        coords: area.coords,
      })),
      visibleText: document.body.innerText.replace(/\s+/g, ' ').trim(),
    };
  }, stage);

  console.log(JSON.stringify(description, null, 2));
  return description;
};

await mkdir(artifactsDirectory, { recursive: true });

const networkEntries: NetworkEntry[] = [];
const requestEntries = new Map<Request, NetworkEntry>();
const pendingNetworkMetadata = new Set<Promise<void>>();
const browser = await chromium.launch({ headless: false });

try {
  const page = await browser.newPage();

  page.on('request', (request) => {
    const resourceType = request.resourceType();
    const requestUrl = request.url();

    if (
      !requestUrl.startsWith('https://busca.inpi.gov.br/') ||
      !['document', 'xhr', 'fetch'].includes(resourceType)
    ) {
      return;
    }

    const entry: NetworkEntry = {
      method: request.method(),
      url: requestUrl,
      resourceType,
      requestContentType: request.headers()['content-type'] ?? null,
      postData: sanitizePostData(request.postData()),
      requestCookiePresent: false,
      status: null,
      responseContentType: null,
      responseSetCookiePresent: false,
    };

    networkEntries.push(entry);
    requestEntries.set(request, entry);

    const metadataTask = request
      .allHeaders()
      .then((headers) => {
        entry.requestContentType = headers['content-type'] ?? entry.requestContentType;
        entry.requestCookiePresent = Boolean(headers.cookie);
      })
      .finally(() => pendingNetworkMetadata.delete(metadataTask));
    pendingNetworkMetadata.add(metadataTask);
  });

  page.on('response', (response) => {
    const entry = requestEntries.get(response.request());
    if (!entry) {
      return;
    }

    entry.status = response.status();
    entry.responseContentType = response.headers()['content-type'] ?? null;

    const metadataTask = response
      .allHeaders()
      .then((headers) => {
        entry.responseContentType = headers['content-type'] ?? entry.responseContentType;
        entry.responseSetCookiePresent = Boolean(headers['set-cookie']);
      })
      .finally(() => pendingNetworkMetadata.delete(metadataTask));
    pendingNetworkMetadata.add(metadataTask);
  });

  await page.goto(baseUrl, { waitUntil: 'load', timeout: 30_000 });
  await page.screenshot({
    path: resolve(artifactsDirectory, '01-pepi-home.png'),
    fullPage: true,
  });

  const home = await describePage(page, 'pepi-home');
  const anonymousTextIsPresent = /Pesquisa anonimamente/i.test(home.visibleText);
  const loginForms = home.forms.filter((form) =>
    form.controls.some(
      (control) => control.tag === 'input' && control.type === 'password',
    ),
  );

  if (!anonymousTextIsPresent || loginForms.length !== 1) {
    throw new Error(
      'O fluxo anônimo não pôde ser identificado de forma inequívoca no DOM observado.',
    );
  }

  const loginForm = loginForms[0];
  if (!loginForm) {
    throw new Error('Formulário de entrada não encontrado após inspeção do DOM.');
  }

  const submitControls = loginForm.controls.filter(
    (control) =>
      (control.tag === 'input' || control.tag === 'button') &&
      control.type === 'submit' &&
      'value' in control &&
      /Continuar/i.test(control.value),
  );

  if (submitControls.length !== 1) {
    throw new Error(
      'A ação Continuar do acesso anônimo não foi identificada de forma inequívoca.',
    );
  }

  const formLocator = page.locator('form').nth(loginForm.index);
  const submitLocator = formLocator.getByRole('button', { name: /Continuar/i });

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    submitLocator.click(),
  ]);

  await page.screenshot({
    path: resolve(artifactsDirectory, '02-anonymous-access.png'),
    fullPage: true,
  });

  const anonymousAccess = await describePage(page, 'anonymous-access');
  const trademarkAreas = anonymousAccess.imageMapAreas
    .map((area, index) => ({ ...area, index }))
    .filter((area) => new URL(area.href).pathname.includes('/jsp/marcas/'));

  if (trademarkAreas.length !== 1) {
    throw new Error(
      'A área de Marcas não foi identificada de forma inequívoca no painel observado.',
    );
  }

  const trademarkArea = trademarkAreas[0];
  if (!trademarkArea) {
    throw new Error('Área de Marcas não encontrada após inspeção do DOM.');
  }

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    page
      .locator('map area[href]')
      .nth(trademarkArea.index)
      .evaluate((area: HTMLAreaElement) => area.click()),
  ]);

  await page.screenshot({
    path: resolve(artifactsDirectory, '03-trademark-base.png'),
    fullPage: true,
  });

  const trademarkEntry = await describePage(page, 'trademark-entry');
  const trademarkNameLinks = trademarkEntry.links.filter((link) => {
    const pathname = new URL(link.href).pathname;
    return link.text === 'Marca' && pathname.endsWith('/Pesquisa_classe_basica.jsp');
  });

  if (trademarkNameLinks.length !== 1) {
    throw new Error(
      'O link da pesquisa por Marca não foi identificado de forma inequívoca no DOM observado.',
    );
  }

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 }),
    page.getByRole('link', { name: 'Marca', exact: true }).click(),
  ]);

  const trademarkSearchForm = await describePage(page, 'trademark-search-form');
  const basicSearchForms = trademarkSearchForm.forms.filter(
    (form) =>
      form.name === 'F_Pesquisa_Classe_Basica' &&
      form.method === 'POST' &&
      new URL(form.actionUrl).pathname === '/pePI/servlet/MarcasServletController',
  );

  if (basicSearchForms.length !== 1) {
    throw new Error(
      'O formulário básico de Marca não foi identificado de forma inequívoca.',
    );
  }

  const basicSearchForm = basicSearchForms[0];
  if (!basicSearchForm) {
    throw new Error('Formulário básico de Marca ausente após inspeção.');
  }

  const radicalControls = basicSearchForm.controls.filter(
    (control) =>
      control.tag === 'input' &&
      control.type === 'radio' &&
      control.name === 'buscaExata' &&
      control.value === 'nao',
  );
  const trademarkInputs = basicSearchForm.controls.filter(
    (control) =>
      control.tag === 'input' && control.type === 'text' && control.name === 'marca',
  );

  if (radicalControls.length !== 1 || trademarkInputs.length !== 1) {
    throw new Error(
      'Os controles observados para pesquisa Radical e nome da Marca não são inequívocos.',
    );
  }

  const basicFormLocator = page.locator('form').nth(basicSearchForm.index);
  await basicFormLocator.locator('input[name="buscaExata"][value="nao"]').check();
  await basicFormLocator.locator('input[name="marca"]').fill('SECTION');

  await page.screenshot({
    path: resolve(artifactsDirectory, '03-trademark-search-form.png'),
    fullPage: true,
  });

  const navigationPromise = page
    .waitForNavigation({ waitUntil: 'load', timeout: 30_000 })
    .catch(() => null);
  await basicFormLocator.getByRole('button', { name: /pesquisar/i }).click();
  const navigationResponse = await navigationPromise;

  await page.waitForLoadState('load');

  const resultsDescription = await describePage(page, 'trademark-search-results');
  const protectionWasShown = /captcha|acesso negado|bloquead[oa]|rate limit/i.test(
    resultsDescription.visibleText,
  );

  await page.screenshot({
    path: resolve(artifactsDirectory, '04-trademark-search-results.png'),
    fullPage: true,
  });

  if (protectionWasShown) {
    throw new Error(
      'Um possível mecanismo de proteção foi exibido após a consulta; a investigação foi interrompida.',
    );
  }

  const resultStructure = await page.evaluate(() => ({
    title: document.title,
    url: window.location.href,
    navigationStatus: null as number | null,
    tables: Array.from(document.querySelectorAll('table')).map((table, index) => {
      const visibleRows = Array.from(table.rows).filter(
        (row) => row.getClientRects().length > 0,
      );

      return {
        index,
        visibleRowCount: visibleRows.length,
        rows: visibleRows.slice(0, 25).map((row) =>
          Array.from(row.cells).map((cell) =>
            cell.innerText.replace(/\s+/g, ' ').trim(),
          ),
        ),
      };
    }),
  }));
  resultStructure.navigationStatus = navigationResponse?.status() ?? null;

  console.log(JSON.stringify({ resultStructure }, null, 2));

  await Promise.allSettled([...pendingNetworkMetadata]);
  const searchRequests = networkEntries.filter(
    (entry) =>
      new URL(entry.url).pathname === '/pePI/servlet/MarcasServletController' &&
      entry.postData?.includes('marca=SECTION'),
  );

  if (searchRequests.length !== 1) {
    throw new Error(
      `Era esperada exatamente uma requisição da consulta SECTION; foram observadas ${searchRequests.length}.`,
    );
  }

  await writeFile(
    resolve(artifactsDirectory, 'result-structure.json'),
    `${JSON.stringify(resultStructure, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    resolve(artifactsDirectory, 'network-summary.json'),
    `${JSON.stringify(networkEntries, null, 2)}\n`,
    'utf8',
  );
} finally {
  await browser.close();
}
