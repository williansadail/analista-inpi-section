import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { load } from 'cheerio';

import {
  InpiHttpClient,
  InpiHttpError,
  InpiProcessParserError,
  parseTrademarkProcessHtml,
} from '../../dist/inpi/index.js';
import type {
  TrademarkProcessDetail,
  TrademarkSearchResult,
} from '../../dist/inpi/index.js';

interface InvestigationCase {
  id: 'A' | 'B' | 'C';
  profile: string;
  mark: string;
  preferredStatus: RegExp;
  processNumber?: string;
}

interface ObservedTable {
  index: number;
  rows: string[][];
}

const CASES: InvestigationCase[] = [
  {
    id: 'A',
    profile: 'registro ou concessão em vigor',
    mark: 'DUOLINGO',
    preferredStatus: /registro.*vigor|concedid|prorroga/i,
  },
  {
    id: 'B',
    profile: 'pedido recente ou em andamento',
    mark: 'CHATGPT',
    preferredStatus: /aguard|pedido|exame|oposi|sobrest|deferid/i,
  },
  {
    id: 'C',
    profile: 'múltiplas classes encontradas naturalmente na busca do caso B',
    mark: 'CHATGPT',
    preferredStatus: /registro.*vigor|concedid|deferid/i,
    processNumber: '501719941',
  },
];

const INVESTIGATION_CASES = process.argv.includes('--case-c')
  ? CASES.filter(({ id }) => id === 'C')
  : CASES.filter(({ id }) => id !== 'C');

const OUTPUT_DIRECTORY = resolve(
  'artifacts/investigation/real-process-variants',
);
const SUMMARY_PATH = resolve(
  OUTPUT_DIRECTORY,
  process.argv.includes('--case-c') ? 'summary-case-c.json' : 'summary.json',
);
const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const dateTimestamp = (value: string) => {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    return 0;
  }

  return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
};

const chooseResult = (
  results: TrademarkSearchResult[],
  preferredStatus: RegExp,
  processNumber?: string,
) => {
  if (processNumber) {
    return results.find((result) => result.processNumber === processNumber);
  }
  const preferred = results.filter(({ status }) => preferredStatus.test(status));
  return [...preferred].sort(
    (left, right) => dateTimestamp(right.priority) - dateTimestamp(left.priority),
  )[0];
};

const tableRows = ($: ReturnType<typeof load>, table: Parameters<typeof $>[0]) =>
  $(table)
    .find('tr')
    .toArray()
    .filter((row) => $(row).closest('table').get(0) === table)
    .map((row) =>
      $(row)
        .children('th, td')
        .toArray()
        .map((cell) => normalizeText($(cell).text())),
    );

const observeHtml = (html: string) => {
  const $ = load(html);
  const tables: ObservedTable[] = $('table')
    .toArray()
    .map((table, index) => ({ index, rows: tableRows($, table) }))
    .filter(({ rows }) => rows.some((cells) => cells.some(Boolean)));
  const allRows = tables.flatMap(({ rows }) => rows);
  const valueFor = (label: RegExp) => {
    const row = allRows.find((cells) => label.test(cells[0] ?? ''));
    if (!row) {
      return { state: 'absent' as const };
    }
    const value = row[1] ?? '';
    return value
      ? { state: 'present-filled' as const, value }
      : { state: 'present-empty' as const, value: '' };
  };
  const findTable = (patterns: RegExp[]) =>
    tables.find(({ rows }) => {
      const cells = rows.flat();
      return patterns.every((pattern) =>
        cells.some((cell) => pattern.test(cell)),
      );
    });
  const dates = findTable([/Data de Depósito/i, /Data de Concessão/i]);
  const classification = findTable([/Classe/i, /Especificação/i]);
  const publications = findTable([/^RPI$/i, /^Despacho$/i]);
  const petitions = findTable([/Protocolo/i, /Serviço/i]);
  const representative = findTable([/Representante|Procurador/i]);

  return {
    title: normalizeText($('title').first().text()),
    processNumber: valueFor(/^N[º°o]\s*do Processo:$/i),
    mark: valueFor(/^Marca:$/i),
    status: valueFor(/^Situação:$/i),
    presentation: valueFor(/^Apresentação:$/i),
    nature: valueFor(/^Natureza:$/i),
    holder: valueFor(/^Titular\(1\):$/i),
    dates: dates?.rows ?? null,
    classification: classification?.rows ?? null,
    representative: representative?.rows ?? null,
    publications: publications?.rows ?? null,
    petitions: petitions?.rows ?? null,
    nonEmptyTables: tables,
  };
};

const sanitizeFixtureCandidate = (html: string, processNumber: string) => {
  const $ = load(html);
  $('script, style, iframe, noscript, object, embed, img, input, button, textarea, select')
    .remove();
  $('form, a').each((_, element) => {
    $(element).replaceWith($(element).contents());
  });
  $('*').each((_, element) => {
    for (const attribute of Object.keys(element.attribs ?? {})) {
      $(element).removeAttr(attribute);
    }
  });

  const relevant =
    /N[º°o]\s*do Processo|Marca:|Situação:|Apresentação:|Natureza:|Classe|Especificação|Titular|Representante|Procurador|Data de Depósito|Data de Concessão|Vigência|Petições|Protocolo|Publicações|RPI|Despacho/i;
  const selectedTables = $('table')
    .toArray()
    .filter((table) => tableRows($, table).flat().some((cell) => relevant.test(cell)))
    .filter(
      (table, _, candidates) =>
        !candidates.some(
          (candidate) =>
            candidate !== table && $.contains(table, candidate),
        ),
    );
  const body = selectedTables
    .map((table) => $.html(table))
    .join('\n\n');

  return `<!doctype html>
<html lang="pt-BR">
  <head><meta charset="utf-8"><title>INPI</title></head>
  <body>
    <!-- REAL OBSERVED FIXTURE: processo ${processNumber}; sanitizado, sem sessão ou ações protegidas. -->
${body}
  </body>
</html>
`;
};

const parserFailure = (error: unknown) => {
  if (!(error instanceof InpiHttpError)) {
    return {
      layer: 'unexpected',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  const cause = error.cause;
  return {
    layer:
      error.code === 'INVALID_PROCESS_DETAIL' ? 'process-parser' : 'http-client',
    code: error.code,
    message: error.message,
    parserCause:
      cause instanceof InpiProcessParserError
        ? { code: cause.code, message: cause.message }
        : null,
  };
};

await mkdir(OUTPUT_DIRECTORY, { recursive: true });
const summary: Array<Record<string, unknown>> = [];
const persistSummary = async () => {
  await writeFile(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
};

for (const investigationCase of INVESTIGATION_CASES) {
  let capturedHtml = '';
  let parsedDetail: TrademarkProcessDetail | undefined;
  const client = new InpiHttpClient({
    processParser: (html) => {
      capturedHtml = html;
      parsedDetail = parseTrademarkProcessHtml(html);
      return parsedDetail;
    },
  });
  const caseSummary: Record<string, unknown> = {
    case: investigationCase.id,
    intendedProfile: investigationCase.profile,
    query: { mark: investigationCase.mark, mode: 'exact' },
    independentClientInstance: true,
    retries: 0,
    protectedActionsAccessed: false,
  };
  summary.push(caseSummary);

  try {
    const search = await client.searchTrademark({
      mark: investigationCase.mark,
      mode: 'exact',
    });
    caseSummary.search = {
      totalResults: search.totalResults,
      totalPages: search.totalPages,
      candidates: search.results.map((result) => ({
        processNumber: result.processNumber,
        priority: result.priority,
        mark: result.mark,
        status: result.status,
        holder: result.holder,
        class: result.class,
      })),
    };

    const selected = chooseResult(
      search.results,
      investigationCase.preferredStatus,
      investigationCase.processNumber,
    );
    if (!selected) {
      caseSummary.outcome = 'no-suitable-result-found';
      await persistSummary();
      continue;
    }
    caseSummary.selected = { ...selected };

    try {
      await client.getTrademarkProcess(selected);
      caseSummary.parserCurrent = {
        accepted: true,
        detail: parsedDetail,
      };
    } catch (error) {
      caseSummary.parserCurrent = {
        accepted: false,
        failure: parserFailure(error),
      };
    }

    if (!capturedHtml) {
      caseSummary.outcome = 'detail-html-not-captured';
      await persistSummary();
      continue;
    }

    const visibleText = normalizeText(load(capturedHtml)('body').text());
    if (
      !visibleText.includes(selected.processNumber) &&
      /captcha|acesso negado|acesso bloqueado|rate limit|muitas requisições|unusual traffic/i.test(
        visibleText,
      )
    ) {
      caseSummary.outcome = 'protection-or-blocking-screen';
      await persistSummary();
      break;
    }

    const observed = observeHtml(capturedHtml);
    caseSummary.observed = observed;
    const candidate = sanitizeFixtureCandidate(
      capturedHtml,
      selected.processNumber,
    );
    const candidatePath = resolve(
      OUTPUT_DIRECTORY,
      `process-detail-${selected.processNumber}.candidate.html`,
    );
    await writeFile(candidatePath, candidate, 'utf8');
    caseSummary.sanitizedCandidatePath = candidatePath;
    caseSummary.outcome = 'detail-observed';
    await persistSummary();
  } catch (error) {
    caseSummary.outcome = 'flow-stopped';
    caseSummary.failure = parserFailure(error);
    await persistSummary();
    if (
      error instanceof InpiHttpError &&
      ['INVALID_SESSION', 'UNEXPECTED_HTTP_STATUS'].includes(error.code)
    ) {
      break;
    }
  }
}

console.log(JSON.stringify(summary, null, 2));
