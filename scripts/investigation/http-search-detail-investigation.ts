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

const PROCESS_NUMBER = '816271577';
const EXPECTED_COD_PEDIDO = '627117';
const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');
const PLAYWRIGHT_EVIDENCE_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'process-detail-playwright.json',
);
const OUTPUT_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'http-search-detail.json',
);

interface Publication {
  rpi: string;
  rpiDate: string;
  dispatch: string;
  certificate: string;
  fullText: string;
  complement: string;
}

interface ParsedDetail {
  title: string;
  processNumber: string;
  mark: string;
  status: string;
  presentation: string;
  nature: string;
  holder: string;
  nationalClass: string;
  specifications: string[];
  filingDate: string;
  publications: Publication[];
}

interface PlaywrightEvidence {
  selectedProcessNumber: string;
  observedLink: {
    href: string;
  };
  detail: {
    title: string;
    tables: Array<{
      rows: Array<{ cells: Array<{ text: string }> }>;
    }>;
  };
}

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const repairMojibake = (value: string) =>
  /[ÃÂ]/.test(value)
    ? Buffer.from(value, 'latin1').toString('utf8')
    : value;

const charsetFrom = (contentType: string | null) =>
  contentType
    ?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]
    ?.toLowerCase() ?? null;

const decodeHtml = async (response: Response, step: string) => {
  const contentType = response.headers.get('content-type');
  const charset = charsetFrom(contentType);
  if (response.status !== 200) {
    throw new Error(`${step} retornou HTTP ${response.status}.`);
  }
  if (
    !contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE) ||
    charset !== INPI_HTML_CHARSET
  ) {
    throw new Error(
      `${step} retornou Content-Type/charset incompatível: ${contentType ?? 'ausente'}.`,
    );
  }

  const html = new TextDecoder(INPI_HTML_CHARSET).decode(
    await response.arrayBuffer(),
  );
  const visibleText = normalizeText(load(html)('body').text());
  if (
    /acesso negado|acesso bloqueado|rate limit|muitas requisições|unusual traffic/i.test(
      visibleText,
    ) ||
    (/captcha|não sou um robô|i'm not a robot/i.test(visibleText) &&
      !visibleText.includes(PROCESS_NUMBER))
  ) {
    throw new Error(`${step} apresentou CAPTCHA ou bloqueio. Execução interrompida.`);
  }

  return { html, contentType, charset };
};

const rowEntriesFromHtml = (html: string) => {
  const $ = load(html);
  const rows = $('tr')
    .toArray()
    .map((row) => ({
      table: $(row).closest('table').get(0),
      cells: $(row)
        .children('th, td')
        .toArray()
        .map((cell) => normalizeText($(cell).text())),
    }));
  return { $, rows };
};

const parseDetailHtml = (html: string): ParsedDetail => {
  const { $, rows } = rowEntriesFromHtml(html);
  const valueFor = (label: RegExp) =>
    rows.find(({ cells }) => label.test(cells[0] ?? ''))?.cells[1] ?? '';

  const classificationHeader = rows.find(
    ({ cells }) =>
      cells.includes('Classe Nacional') &&
      cells.includes('Sub-Classe Nacional') &&
      cells.some((cell) => cell.includes('Especificação')),
  );
  const classificationRows = classificationHeader
    ? rows.filter(
        ({ table, cells }) =>
          table === classificationHeader.table &&
          cells !== classificationHeader.cells &&
          cells.length >= 2 &&
          cells.some(Boolean),
      )
    : [];
  const firstClassRow = classificationRows.find(({ cells }) => cells.length >= 3);
  const specifications = classificationRows
    .map(({ cells }) => cells.at(-1) ?? '')
    .filter((value) => value && !/^\d+$/.test(value));

  const dateHeader = rows.find(
    ({ cells }) =>
      cells.includes('Data de Depósito') && cells.includes('Data de Concessão'),
  );
  const dateValueRow = dateHeader
    ? rows.find(
        ({ table, cells }) =>
          table === dateHeader.table &&
          cells !== dateHeader.cells &&
          cells.some((cell) => /^\d{2}\/\d{2}\/\d{4}$/.test(cell)),
      )
    : undefined;

  const publicationsHeader = rows.find(
    ({ cells }) =>
      cells.includes('RPI') &&
      cells.includes('Data RPI') &&
      cells.includes('Despacho') &&
      cells.includes('Complemento do Despacho'),
  );
  const publications = publicationsHeader
    ? rows
        .filter(
          ({ table, cells }) =>
            table === publicationsHeader.table &&
            /^\d{4}$/.test(cells[0] ?? '') &&
            cells.length >= 6,
        )
        .map(({ cells }) => ({
          rpi: cells[0] ?? '',
          rpiDate: cells[1] ?? '',
          // Cheerio inclui a descrição oculta pelo accordion; o campo visível é o código.
          dispatch: cells[2]?.match(/^\d+/)?.[0] ?? cells[2] ?? '',
          certificate: cells[3] ?? '',
          fullText: cells[4] ?? '',
          complement: cells[5] ?? '',
        }))
    : [];

  return {
    title: normalizeText($('title').first().text()),
    processNumber: valueFor(/^N[º°o]\s*do Processo:$/i),
    mark: valueFor(/^Marca:$/i),
    status: valueFor(/^Situação:$/i),
    presentation: valueFor(/^Apresentação:$/i),
    nature: valueFor(/^Natureza:$/i),
    holder: valueFor(/^Titular\(1\):$/i),
    nationalClass: firstClassRow?.cells[0] ?? '',
    specifications,
    filingDate: dateValueRow?.cells[0] ?? '',
    publications,
  };
};

const parsePlaywrightDetail = (evidence: PlaywrightEvidence): ParsedDetail => {
  const tables = evidence.detail.tables.map(({ rows }) =>
    rows.map(({ cells }) => cells.map(({ text }) => repairMojibake(text))),
  );
  const allRows = tables.flat();
  const valueFor = (label: RegExp) =>
    allRows.find((cells) => label.test(cells[0] ?? ''))?.[1] ?? '';
  const classification = tables.find((rows) =>
    rows.some(
      (cells) =>
        cells.includes('Classe Nacional') &&
        cells.includes('Sub-Classe Nacional'),
    ),
  );
  const classificationRows =
    classification?.filter(
      (cells) =>
        cells.length >= 2 &&
        !cells.includes('Classe Nacional') &&
        cells.some(Boolean),
    ) ?? [];
  const publicationsTable = tables.find((rows) =>
    rows.some(
      (cells) =>
        cells.includes('RPI') && cells.includes('Complemento do Despacho'),
    ),
  );
  const dates = tables.find((rows) =>
    rows.some((cells) => cells.includes('Data de Depósito')),
  );

  return {
    title: evidence.detail.title,
    processNumber: valueFor(/^N[º°o]\s*do Processo:$/i),
    mark: valueFor(/^Marca:$/i),
    status: valueFor(/^Situação:$/i),
    presentation: valueFor(/^Apresentação:$/i),
    nature: valueFor(/^Natureza:$/i),
    holder: valueFor(/^Titular\(1\):$/i),
    nationalClass:
      classificationRows.find(
        (cells) => cells.length >= 3 && /^\d{1,2}$/.test(cells[0] ?? ''),
      )?.[0] ?? '',
    specifications: classificationRows
      .map((cells) => cells.at(-1) ?? '')
      .filter((value) => value && !/^\d+$/.test(value)),
    filingDate:
      dates
        ?.find((cells) => cells.some((cell) => /^\d{2}\/\d{2}\/\d{4}$/.test(cell)))
        ?.[0] ?? '',
    publications:
      publicationsTable
        ?.filter((cells) => /^\d{4}$/.test(cells[0] ?? '') && cells.length >= 6)
        .map((cells) => ({
          rpi: cells[0] ?? '',
          rpiDate: cells[1] ?? '',
          dispatch: cells[2] ?? '',
          certificate: cells[3] ?? '',
          fullText: cells[4] ?? '',
          complement: cells[5] ?? '',
        })) ?? [],
  };
};

const evidence = JSON.parse(
  await readFile(PLAYWRIGHT_EVIDENCE_PATH, 'utf8'),
) as PlaywrightEvidence;
if (evidence.selectedProcessNumber !== PROCESS_NUMBER) {
  throw new Error('A evidência Playwright não corresponde ao processo selecionado.');
}
const playwrightDetail = parsePlaywrightDetail(evidence);

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
const result: Record<string, unknown> = {
  query: { mark: 'SECTION', mode: 'radical' },
  selectedProcessNumber: PROCESS_NUMBER,
  sameSessionInstanceForSearchAndDetail: true,
  sessionCookieKeptOnlyInMemory: true,
  paginationPerformed: false,
  protectedActionsAttempted: false,
};
const persist = async () => {
  await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(result, null, 2));
};

try {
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

  const searchResponse = await session.request(INPI_HTTP_URLS.trademarkSearch, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: searchBody,
  });
  const searchDecoded = await decodeHtml(searchResponse, 'Busca Radical por SECTION');
  const searchPage = load(searchDecoded.html);
  const matchingLinks = searchPage('a[href]')
    .toArray()
    .filter(
      (link) => normalizeText(searchPage(link).text()) === PROCESS_NUMBER,
    );
  if (matchingLinks.length !== 1 || !matchingLinks[0]) {
    throw new Error(`O link do processo ${PROCESS_NUMBER} não foi encontrado de forma única.`);
  }

  const rawHref = searchPage(matchingLinks[0]).attr('href');
  if (!rawHref) {
    throw new Error(`O link do processo ${PROCESS_NUMBER} não possui href.`);
  }
  const detailUrl = new URL(rawHref, INPI_HTTP_URLS.trademarkSearch);
  const capturedParameters = Object.fromEntries(detailUrl.searchParams);
  const capturedCodPedido = detailUrl.searchParams.get('CodPedido');
  if (
    detailUrl.origin !== new URL(INPI_HTTP_URLS.trademarkSearch).origin ||
    detailUrl.pathname !== new URL(INPI_HTTP_URLS.trademarkSearch).pathname ||
    detailUrl.searchParams.get('Action') !== 'detail' ||
    !capturedCodPedido ||
    !/^\d+$/.test(capturedCodPedido) ||
    detailUrl.searchParams.size !== 2
  ) {
    throw new Error('O href real do processo não corresponde ao contrato observado.');
  }
  if (capturedCodPedido !== EXPECTED_COD_PEDIDO) {
    throw new Error(
      `O CodPedido capturado (${capturedCodPedido}) diverge da evidência anterior.`,
    );
  }

  result.search = {
    method: 'POST',
    endpoint: INPI_HTTP_URLS.trademarkSearch,
    status: searchResponse.status,
    contentType: searchDecoded.contentType,
    charset: searchDecoded.charset,
    resultsPage: 1,
    targetFoundOnFirstPage: true,
  };
  result.capturedDetailLink = {
    processNumber: PROCESS_NUMBER,
    href: detailUrl.href,
    parameters: capturedParameters,
    codPedido: capturedCodPedido,
    codPedidoWasHardcodedForExtraction: false,
    matchedPreviousEvidence: true,
  };

  // Único detalhe: imediatamente após a busca e na mesma InpiSession.
  const detailResponse = await session.request(detailUrl.href);
  const detailDecoded = await decodeHtml(detailResponse, 'Detalhe após pesquisa');
  const detail = parseDetailHtml(detailDecoded.html);
  result.detail = {
    method: 'GET',
    url: detailUrl.href,
    status: detailResponse.status,
    contentType: detailDecoded.contentType,
    charset: detailDecoded.charset,
    redirect: null,
    setCookiePresent: detailResponse.headers.has('set-cookie'),
    parsed: detail,
  };

  if (
    detail.processNumber !== PROCESS_NUMBER ||
    detail.mark !== 'SECTION' ||
    !detail.status ||
    !detail.holder ||
    !detail.nationalClass ||
    detail.specifications.length === 0 ||
    detail.publications.length === 0
  ) {
    throw new Error('O HTML retornado não contém todos os campos básicos esperados.');
  }

  const comparison = {
    titleMatches: detail.title === playwrightDetail.title,
    processNumberMatches: detail.processNumber === playwrightDetail.processNumber,
    markMatches: detail.mark === playwrightDetail.mark,
    statusMatches: detail.status === playwrightDetail.status,
    presentationMatches: detail.presentation === playwrightDetail.presentation,
    natureMatches: detail.nature === playwrightDetail.nature,
    holderMatches: detail.holder === playwrightDetail.holder,
    nationalClassMatches:
      detail.nationalClass === playwrightDetail.nationalClass,
    specificationsMatch:
      JSON.stringify(detail.specifications) ===
      JSON.stringify(playwrightDetail.specifications),
    filingDateMatches: detail.filingDate === playwrightDetail.filingDate,
    publicationsCountMatches:
      detail.publications.length === playwrightDetail.publications.length &&
      detail.publications.length === 5,
    publicationsMatch:
      JSON.stringify(detail.publications) ===
      JSON.stringify(playwrightDetail.publications),
  };
  result.comparisonWithPlaywright = {
    ...comparison,
    fullyMatched: Object.values(comparison).every(Boolean),
  };
  result.observedStateDependency = {
    sameSessionRequiredByObservedFlow: true,
    priorSearchRequiredByObservedFlow: true,
    codPedidoObtainedFromCurrentResults: true,
    detailRequestedImmediatelyAfterSearch: true,
    exactServerStateMechanismDetermined: false,
    additionalExperimentsPerformed: false,
  };

  if (!Object.values(comparison).every(Boolean)) {
    throw new Error('O detalhe HTTP não coincidiu integralmente com o Playwright.');
  }

  await persist();
} catch (error) {
  result.stoppedBecause = error instanceof Error ? error.message : String(error);
  await persist();
  throw error;
}
