import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { load } from 'cheerio';

import {
  INPI_HTML_CHARSET,
  INPI_HTML_CONTENT_TYPE,
} from '../../dist/inpi/http/inpi-http.constants.js';
import { InpiSession } from '../../dist/inpi/http/inpi-session.js';

const PROCESS_NUMBER = '816271577';
const COD_PEDIDO = '627117';
const DETAIL_ENDPOINT =
  'https://busca.inpi.gov.br/pePI/servlet/MarcasServletController';
const ARTIFACTS_DIRECTORY = resolve('artifacts/investigation');
const PLAYWRIGHT_EVIDENCE_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'process-detail-playwright.json',
);
const OUTPUT_PATH = resolve(
  ARTIFACTS_DIRECTORY,
  'http-process-detail.json',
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
  filingDate: string;
  publications: Publication[];
  passiveRecaptchaIframePresent: boolean;
}

interface PlaywrightEvidence {
  selectedProcessNumber: string;
  observedLink: {
    text: string;
    href: string;
    endpoint: string;
    onclick: string | null;
    queryParameters: Array<{ name: string; value: string }>;
  };
  detail: {
    title: string;
    tables: Array<{
      rows: Array<{ cells: Array<{ text: string }> }>;
    }>;
  };
}

interface ResponseObservation {
  request: {
    method: 'GET';
    url: string;
    parameters: Record<string, string>;
    requestHadCookie: boolean;
  };
  response: {
    status: number;
    finalUrl: string;
    contentType: string | null;
    charset: string | null;
    redirect: { status: number; location: string } | null;
    setCookiePresent: boolean;
  };
  parsed: ParsedDetail | null;
  blockingProtectionDetected: boolean;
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

const sanitizeUrl = (rawUrl: string) => {
  const url = new URL(rawUrl);
  url.pathname = url.pathname.replace(/;jsessionid=[^/?#;]*/gi, ';jsessionid=[redacted]');
  for (const name of [...url.searchParams.keys()]) {
    if (/session|token|senha|password|csrf/i.test(name)) {
      url.searchParams.set(name, '[redacted]');
    }
  }
  return url.href;
};

const parseDetailHtml = (html: string): ParsedDetail => {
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

  const valueFor = (label: RegExp) => {
    const row = rows.find(({ cells }) => label.test(cells[0] ?? ''));
    return row?.cells[1] ?? '';
  };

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
          cells.length >= 2,
      )
    : [];
  const firstClassRow = classificationRows.find(({ cells }) => cells.length >= 3);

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
          dispatch: cells[2] ?? '',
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
    filingDate: dateValueRow?.cells[0] ?? '',
    publications,
    passiveRecaptchaIframePresent:
      $('iframe[src*="recaptcha" i]').length > 0,
  };
};

const parsePlaywrightDetail = (evidence: PlaywrightEvidence): ParsedDetail => {
  const tables = evidence.detail.tables.map(({ rows }) =>
    rows.map(({ cells }) => cells.map(({ text }) => repairMojibake(text))),
  );
  const allRows = tables.flat();
  const valueFor = (label: RegExp) => {
    const row = allRows.find((cells) => label.test(cells[0] ?? ''));
    return row?.[1] ?? '';
  };
  const classification = tables.find((rows) =>
    rows.some(
      (cells) =>
        cells.includes('Classe Nacional') &&
        cells.includes('Sub-Classe Nacional'),
    ),
  );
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
      classification
        ?.find((cells) => cells.length >= 3 && /^\d{1,2}$/.test(cells[0] ?? ''))
        ?.[0] ?? '',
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
    passiveRecaptchaIframePresent: true,
  };
};

const hasBlockingProtection = (html: string, parsed: ParsedDetail) => {
  const visibleText = normalizeText(load(html)('body').text());
  const explicitBlock =
    /acesso negado|acesso bloqueado|rate limit|muitas requisições|unusual traffic/i.test(
      visibleText,
    );
  const visibleCaptchaInsteadOfDetail =
    /captcha|não sou um robô|i'm not a robot/i.test(visibleText) &&
    parsed.processNumber !== PROCESS_NUMBER;
  return explicitBlock || visibleCaptchaInsteadOfDetail;
};

const observeResponse = async (
  response: Response,
  requestHadCookie: boolean,
): Promise<ResponseObservation> => {
  const contentType = response.headers.get('content-type');
  const charset = charsetFrom(contentType);
  const location = response.headers.get('location');
  const redirect =
    location && [301, 302, 303, 307, 308].includes(response.status)
      ? {
          status: response.status,
          location: sanitizeUrl(new URL(location, response.url).href),
        }
      : null;
  const html = new TextDecoder(charset ?? 'utf-8').decode(
    await response.arrayBuffer(),
  );
  const isHtml = contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE) ?? false;
  const parsed = response.status === 200 && isHtml ? parseDetailHtml(html) : null;
  const blockingProtectionDetected = parsed
    ? hasBlockingProtection(html, parsed)
    : false;
  const detailUrl = new URL(response.url || `${DETAIL_ENDPOINT}?Action=detail&CodPedido=${COD_PEDIDO}`);

  return {
    request: {
      method: 'GET',
      url: sanitizeUrl(detailUrl.href),
      parameters: Object.fromEntries(detailUrl.searchParams),
      requestHadCookie,
    },
    response: {
      status: response.status,
      finalUrl: sanitizeUrl(response.url || detailUrl.href),
      contentType,
      charset,
      redirect,
      setCookiePresent: response.headers.has('set-cookie'),
    },
    parsed,
    blockingProtectionDetected,
  };
};

const assertBasicDetail = (
  observation: ResponseObservation,
  step: string,
) => {
  if (observation.blockingProtectionDetected) {
    throw new Error(`${step}: CAPTCHA ou bloqueio detectado no HTML básico.`);
  }
  if (observation.response.status !== 200 || observation.response.redirect) {
    throw new Error(
      `${step}: resposta HTTP ${observation.response.status} ou redirect inesperado.`,
    );
  }
  if (
    !observation.response.contentType
      ?.toLowerCase()
      .includes(INPI_HTML_CONTENT_TYPE) ||
    observation.response.charset !== INPI_HTML_CHARSET
  ) {
    throw new Error(`${step}: Content-Type ou charset incompatível.`);
  }
  if (
    observation.parsed?.processNumber !== PROCESS_NUMBER ||
    observation.parsed.mark !== 'SECTION'
  ) {
    throw new Error(`${step}: o HTML não contém o detalhe esperado.`);
  }
};

await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
const evidence = JSON.parse(
  await readFile(PLAYWRIGHT_EVIDENCE_PATH, 'utf8'),
) as PlaywrightEvidence;
const observedParameters = Object.fromEntries(
  evidence.observedLink.queryParameters.map(({ name, value }) => [name, value]),
);
const detailUrl = new URL(evidence.observedLink.href);

if (
  evidence.selectedProcessNumber !== PROCESS_NUMBER ||
  evidence.observedLink.text !== PROCESS_NUMBER ||
  evidence.observedLink.endpoint !== DETAIL_ENDPOINT ||
  evidence.observedLink.onclick !== null ||
  observedParameters.Action !== 'detail' ||
  observedParameters.CodPedido !== COD_PEDIDO ||
  evidence.observedLink.queryParameters.length !== 2
) {
  throw new Error('A evidência local do href de detalhe não corresponde ao fluxo observado.');
}

const playwrightDetail = parsePlaywrightDetail(evidence);
const result: {
  selectedProcessNumber: string;
  codPedido: string;
  codPedidoOrigin: Record<string, unknown>;
  withNewAnonymousSession?: ResponseObservation;
  withoutPreinitializedSession?: ResponseObservation;
  comparisonWithPlaywright?: Record<string, boolean>;
  conclusions?: Record<string, unknown>;
  stoppedBecause?: string;
} = {
  selectedProcessNumber: PROCESS_NUMBER,
  codPedido: COD_PEDIDO,
  codPedidoOrigin: {
    evidence: 'process-detail-playwright.json',
    href: sanitizeUrl(evidence.observedLink.href),
    parameters: observedParameters,
    presentDirectlyInSearchResultHref: true,
    treatedAsOpaqueInternalIdentifier: true,
    mathematicalDerivationAttempted: false,
  },
};

const persist = async () => {
  await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(result, null, 2));
};

try {
  // Parte A: inicializa a sessão anônima, mas não executa pesquisa de marca.
  const session = new InpiSession();
  await session.ensureAnonymousSession();
  const sessionResponse = await session.request(detailUrl.href);
  result.withNewAnonymousSession = await observeResponse(sessionResponse, true);
  assertBasicDetail(result.withNewAnonymousSession, 'GET com sessão anônima nova');

  // Parte B: único GET adicional, sem inicialização e sem Cookie enviado.
  const noSessionResponse = await fetch(detailUrl.href, { redirect: 'manual' });
  result.withoutPreinitializedSession = await observeResponse(
    noSessionResponse,
    false,
  );
  if (result.withoutPreinitializedSession.blockingProtectionDetected) {
    throw new Error('GET sem sessão prévia: CAPTCHA ou bloqueio detectado no HTML básico.');
  }

  const httpDetail = result.withNewAnonymousSession.parsed;
  if (!httpDetail) {
    throw new Error('O detalhe HTTP com sessão não pôde ser interpretado.');
  }
  const comparison = {
    titleMatches: httpDetail.title === playwrightDetail.title,
    processNumberMatches:
      httpDetail.processNumber === playwrightDetail.processNumber &&
      httpDetail.processNumber === PROCESS_NUMBER,
    markMatches:
      httpDetail.mark === playwrightDetail.mark && httpDetail.mark === 'SECTION',
    statusMatches: httpDetail.status === playwrightDetail.status,
    presentationMatches:
      httpDetail.presentation === playwrightDetail.presentation,
    natureMatches: httpDetail.nature === playwrightDetail.nature,
    holderMatches: httpDetail.holder === playwrightDetail.holder,
    nationalClassMatches:
      httpDetail.nationalClass === playwrightDetail.nationalClass,
    filingDateMatches: httpDetail.filingDate === playwrightDetail.filingDate,
    publicationsCountMatches:
      httpDetail.publications.length === playwrightDetail.publications.length &&
      httpDetail.publications.length === 5,
    publicationsMatch:
      JSON.stringify(httpDetail.publications) ===
      JSON.stringify(playwrightDetail.publications),
  };
  result.comparisonWithPlaywright = comparison;

  const noSessionDetail = result.withoutPreinitializedSession.parsed;
  const noSessionReturnedExpectedDetail =
    result.withoutPreinitializedSession.response.status === 200 &&
    result.withoutPreinitializedSession.response.redirect === null &&
    noSessionDetail?.processNumber === PROCESS_NUMBER &&
    noSessionDetail.mark === 'SECTION';

  result.conclusions = {
    directHttpBasicDetailWorks: Object.values(comparison).every(Boolean),
    worksWithFreshAnonymousSessionWithoutPriorSearch: true,
    worksWithoutPreinitializedSession: noSessionReturnedExpectedDetail,
    endpointCreatedCookieWithoutPreinitializedSession:
      result.withoutPreinitializedSession.response.setCookiePresent,
    priorSearchRequired: false,
    codPedidoAvailableInSearchResultHref: true,
    processNumberAndCodPedidoCanBeCapturedTogetherDuringSearch: true,
    codPedidoIsOpaqueInternalIdentifier: true,
    directLookupByProcessNumberProven: false,
    downloadOrRecaptchaInteractionAttempted: false,
  };

  if (!Object.values(comparison).every(Boolean)) {
    throw new Error('O HTML via HTTP não coincidiu integralmente com o Playwright.');
  }

  await persist();
} catch (error) {
  result.stoppedBecause = error instanceof Error ? error.message : String(error);
  await persist();
  throw error;
}
