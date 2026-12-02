import { load, type CheerioAPI } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

import { InpiProcessParserError } from '../errors/inpi-process-parser.error.js';
import type {
  TrademarkClass,
  TrademarkPetition,
  TrademarkProcessDetail,
  TrademarkPublication,
} from '../types/trademark-process.types.js';

interface RowObservation {
  element: Element;
  table: AnyNode | undefined;
  cells: string[];
}

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const matchesHeader = (value: string, header: string) =>
  value === header || value.startsWith(`${header} `);

const observeRows = ($: CheerioAPI): RowObservation[] =>
  $('tr')
    .toArray()
    .map((element) => ({
      element,
      table: $(element).closest('table').get(0),
      cells: $(element)
        .children('th, td')
        .toArray()
        .map((cell) => normalizeText($(cell).text())),
    }));

const valueForLabel = (
  rows: RowObservation[],
  label: RegExp,
  code:
    | 'PROCESS_NUMBER_NOT_FOUND'
    | 'MARK_NOT_FOUND'
    | 'INCOMPATIBLE_MAIN_BLOCK',
  description: string,
) => {
  const matchingRows = rows.filter(({ cells }) => label.test(cells[0] ?? ''));
  const value = matchingRows[0]?.cells[1] ?? '';

  if (matchingRows.length !== 1 || !value) {
    throw new InpiProcessParserError(
      code,
      `Não foi possível determinar ${description} no detalhe do INPI.`,
    );
  }

  return value;
};

const findHeaderRow = (
  rows: RowObservation[],
  requiredHeaders: readonly string[],
  code: 'INCOMPATIBLE_MAIN_BLOCK' | 'INCOMPATIBLE_PUBLICATIONS_TABLE',
  description: string,
) => {
  const matches = rows.filter(({ cells }) =>
    requiredHeaders.every((header) => cells.includes(header)),
  );

  if (matches.length !== 1 || !matches[0]?.table) {
    throw new InpiProcessParserError(
      code,
      `${description} ausente, ambígua ou com cabeçalhos incompatíveis.`,
    );
  }

  return matches[0];
};

const rowsInSameTable = (
  rows: RowObservation[],
  headerRow: RowObservation,
) =>
  rows.filter(
    ({ element, table }) =>
      table === headerRow.table && element !== headerRow.element,
  );

const matchingHeaderRows = (
  rows: RowObservation[],
  requiredHeaders: readonly string[],
) =>
  rows.filter(
    ({ cells, table }) =>
      table && requiredHeaders.every((header) => cells.includes(header)),
  );

const parseLegacyClassification = (
  rows: RowObservation[],
  header: RowObservation,
): TrademarkClass[] => {
  const dataRows = rowsInSameTable(rows, header).filter(({ cells }) =>
    cells.some(Boolean),
  );
  const classes = new Set<string>();
  const specifications: string[] = [];
  let currentClass = '';

  for (const { cells } of dataRows) {
    let specification = '';

    if (cells.length >= 3) {
      currentClass = cells[0] ?? '';
      const subclass = cells[1] ?? '';
      specification = cells[2] ?? '';
      if (!/^\d+$/.test(currentClass) || !/^\d+$/.test(subclass)) {
        throw new InpiProcessParserError(
          'INVALID_CLASSIFICATION_ROW',
          'Linha de classificação com classe ou subclasse inválida.',
        );
      }
      classes.add(currentClass);
    } else if (cells.length === 2 && currentClass) {
      const subclass = cells[0] ?? '';
      specification = cells[1] ?? '';
      if (!/^\d+$/.test(subclass)) {
        throw new InpiProcessParserError(
          'INVALID_CLASSIFICATION_ROW',
          'Linha de classificação com subclasse inválida.',
        );
      }
    } else {
      throw new InpiProcessParserError(
        'INVALID_CLASSIFICATION_ROW',
        'Linha inesperada na tabela de classificação.',
      );
    }

    if (!specification) {
      throw new InpiProcessParserError(
        'INVALID_CLASSIFICATION_ROW',
        'Especificação vazia na tabela de classificação.',
      );
    }
    specifications.push(specification);
  }

  if (classes.size !== 1 || specifications.length === 0) {
    throw new InpiProcessParserError(
      'INVALID_CLASSIFICATION_ROW',
      'A classificação do processo não corresponde à estrutura suportada.',
    );
  }

  const trademarkClass = [...classes][0];
  if (!trademarkClass) {
    throw new InpiProcessParserError(
      'INVALID_CLASSIFICATION_ROW',
      'A classe do processo está ausente.',
    );
  }

  return [
    {
      code: trademarkClass,
      system: 'national',
      specifications,
    },
  ];
};

const extractNiceSpecifications = (
  $: CheerioAPI,
  row: RowObservation,
  specificationIndex: number,
) => {
  const cell = $(row.element).children('th, td').eq(specificationIndex);
  const nestedSpecifications: string[] = [];

  for (const table of cell.find('table').toArray()) {
    const nestedRows = $(table)
      .find('tr')
      .toArray()
      .filter((element) => $(element).closest('table').get(0) === table)
      .map((element) =>
        $(element)
          .children('th, td')
          .toArray()
          .map((nestedCell) => normalizeText($(nestedCell).text())),
      );
    const headerIndex = nestedRows.findIndex((cells) =>
      cells.includes('Especificação'),
    );
    if (headerIndex < 0) {
      continue;
    }

    for (const cells of nestedRows.slice(headerIndex + 1)) {
      const value = [...cells].reverse().find(Boolean);
      if (value) {
        nestedSpecifications.push(value);
      }
    }
  }

  if (nestedSpecifications.length > 0) {
    return nestedSpecifications;
  }

  const flatValue = normalizeText(cell.text());
  return flatValue ? [flatValue] : [];
};

const parseNiceClassification = (
  $: CheerioAPI,
  rows: RowObservation[],
  header: RowObservation,
): TrademarkClass[] => {
  const classIndex = header.cells.indexOf('Classe de Nice');
  const statusIndex = header.cells.indexOf('Situação da Classe');
  const specificationIndex = header.cells.indexOf('Especificação');
  const dataRows = rowsInSameTable(rows, header).filter(({ cells }) =>
    cells.some(Boolean),
  );
  const seenCodes = new Set<string>();
  const classes: TrademarkClass[] = [];

  for (const row of dataRows) {
    if (row.cells.length !== header.cells.length) {
      throw new InpiProcessParserError(
        'INVALID_CLASSIFICATION_ROW',
        'Linha da classificação de Nice com quantidade inesperada de células.',
      );
    }

    const classValue = row.cells[classIndex] ?? '';
    const match = classValue.match(/^NCL\((\d+)\)\s+(\d{2})(?:\s|$)/i);
    const edition = match?.[1];
    const code = match?.[2];
    const status = row.cells[statusIndex] ?? '';
    const specifications = extractNiceSpecifications(
      $,
      row,
      specificationIndex,
    );

    if (!edition || !code || !status || specifications.length === 0) {
      throw new InpiProcessParserError(
        'INVALID_CLASSIFICATION_ROW',
        'Linha da classificação de Nice sem edição, código, situação ou especificação válida.',
      );
    }
    if (seenCodes.has(code)) {
      throw new InpiProcessParserError(
        'INVALID_CLASSIFICATION_ROW',
        `A classe de Nice ${code} apareceu mais de uma vez na mesma tabela.`,
      );
    }

    seenCodes.add(code);
    classes.push({
      code,
      system: 'nice',
      edition,
      status,
      specifications,
    });
  }

  if (classes.length === 0) {
    throw new InpiProcessParserError(
      'INVALID_CLASSIFICATION_ROW',
      'A tabela de classificação de Nice não contém classes.',
    );
  }

  return classes;
};

const parseClassification = ($: CheerioAPI, rows: RowObservation[]) => {
  const legacyHeaders = matchingHeaderRows(rows, [
    'Classe Nacional',
    'Sub-Classe Nacional',
    'Especificação Sub-Classe Nacional',
  ]);
  const niceHeaders = matchingHeaderRows(rows, [
    'Classe de Nice',
    'Situação da Classe',
    'Especificação',
  ]);

  if (legacyHeaders.length + niceHeaders.length !== 1) {
    throw new InpiProcessParserError(
      'UNSUPPORTED_CLASSIFICATION_STRUCTURE',
      'A classificação está ausente, ambígua ou não corresponde aos formatos nacional antigo e Nice moderno.',
    );
  }

  const legacyHeader = legacyHeaders[0];
  if (legacyHeader) {
    return parseLegacyClassification(rows, legacyHeader);
  }

  const niceHeader = niceHeaders[0];
  if (!niceHeader) {
    throw new InpiProcessParserError(
      'UNSUPPORTED_CLASSIFICATION_STRUCTURE',
      'A tabela de classificação reconhecida não possui cabeçalho válido.',
    );
  }
  return parseNiceClassification($, rows, niceHeader);
};

const parseDates = (rows: RowObservation[]) => {
  const headers = rows.filter(
    ({ cells, table }) =>
      table && cells.some((cell) => matchesHeader(cell, 'Data de Depósito')),
  );
  const header = headers[0];
  if (headers.length !== 1 || !header) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_MAIN_BLOCK',
      'Tabela de datas ausente, ambígua ou com cabeçalhos incompatíveis.',
    );
  }

  const indexFor = (name: string) => {
    const indexes = header.cells
      .map((cell, index) => (matchesHeader(cell, name) ? index : -1))
      .filter((index) => index >= 0);
    if (indexes.length > 1) {
      throw new InpiProcessParserError(
        'INCOMPATIBLE_MAIN_BLOCK',
        `O cabeçalho ${name} está ambíguo na tabela de datas.`,
      );
    }
    return indexes[0];
  };

  const filingDateIndex = indexFor('Data de Depósito');
  if (filingDateIndex === undefined) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_MAIN_BLOCK',
      'A tabela de datas não possui a data de depósito.',
    );
  }

  const valueRows = rowsInSameTable(rows, header).filter(({ cells }) =>
    cells.some(Boolean),
  );
  const valueRow = valueRows[0];
  const filingDate = valueRow?.cells[filingDateIndex] ?? '';
  if (
    valueRows.length !== 1 ||
    !valueRow ||
    !/^\d{2}\/\d{2}\/\d{4}$/.test(filingDate)
  ) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_MAIN_BLOCK',
      'A data de depósito está ausente ou possui formato inesperado.',
    );
  }

  const optionalDate = (headerName: string) => {
    const index = indexFor(headerName);
    if (index === undefined) {
      return undefined;
    }
    if (index >= valueRow.cells.length) {
      throw new InpiProcessParserError(
        'INCOMPATIBLE_MAIN_BLOCK',
        `A coluna ${headerName} não possui célula correspondente.`,
      );
    }

    const value = valueRow.cells[index] ?? '';
    if (!value) {
      return undefined;
    }
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
      throw new InpiProcessParserError(
        'INCOMPATIBLE_MAIN_BLOCK',
        `A coluna ${headerName} possui formato inesperado.`,
      );
    }
    return value;
  };

  const concessionDate = optionalDate('Data de Concessão');
  const validityDate = optionalDate('Data de Vigência');

  return {
    filingDate,
    ...(concessionDate ? { concessionDate } : {}),
    ...(validityDate ? { validityDate } : {}),
  };
};

const parseRepresentative = (rows: RowObservation[]) => {
  const matchingRows = rows.filter(({ cells }) =>
    /^Procurador:$/i.test(cells[0] ?? ''),
  );
  if (matchingRows.length > 1) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_MAIN_BLOCK',
      'O procurador está ambíguo no detalhe do INPI.',
    );
  }

  return matchingRows[0]?.cells[1] || undefined;
};

const parsePetitions = (rows: RowObservation[]): TrademarkPetition[] => {
  const identifyingHeaders = ['Pgo', 'Protocolo', 'Serviço', 'Cliente'];
  const candidates = rows.filter(({ cells, table }) => {
    if (!table) {
      return false;
    }
    const matchCount = identifyingHeaders.filter((header) =>
      cells.some((cell) => matchesHeader(cell, header)),
    ).length;
    return matchCount >= 2;
  });

  if (candidates.length === 0) {
    return [];
  }
  if (candidates.length !== 1) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_PETITIONS_TABLE',
      'Tabela de petições ambígua no detalhe do INPI.',
    );
  }

  const header = candidates[0];
  if (!header) {
    return [];
  }
  const uniqueIndexFor = (name: string) => {
    const indexes = header.cells
      .map((cell, index) => (matchesHeader(cell, name) ? index : -1))
      .filter((index) => index >= 0);
    if (indexes.length !== 1) {
      throw new InpiProcessParserError(
        'INCOMPATIBLE_PETITIONS_TABLE',
        `O cabeçalho ${name} está ausente ou ambíguo na tabela de petições.`,
      );
    }
    return indexes[0] as number;
  };

  uniqueIndexFor('Pgo');
  const protocolIndex = uniqueIndexFor('Protocolo');
  const serviceIndex = uniqueIndexFor('Serviço');
  const clientIndex = uniqueIndexFor('Cliente');
  const dateIndexes = header.cells
    .map((cell, index) =>
      matchesHeader(cell, 'Data') &&
      index > protocolIndex &&
      index < serviceIndex
        ? index
        : -1,
    )
    .filter((index) => index >= 0);

  if (
    dateIndexes.length !== 1 ||
    !(protocolIndex < dateIndexes[0]!) ||
    !(dateIndexes[0]! < serviceIndex) ||
    !(serviceIndex < clientIndex)
  ) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_PETITIONS_TABLE',
      'A ordem dos cabeçalhos da tabela de petições é incompatível.',
    );
  }

  const dateIndex = dateIndexes[0];
  if (dateIndex === undefined) {
    throw new InpiProcessParserError(
      'INCOMPATIBLE_PETITIONS_TABLE',
      'A data está ausente na tabela de petições.',
    );
  }
  const maximumIndex = Math.max(
    protocolIndex,
    dateIndex,
    serviceIndex,
    clientIndex,
  );

  return rowsInSameTable(rows, header)
    .filter(({ cells }) => cells.some(Boolean))
    .map(({ cells }) => {
      if (cells.length <= maximumIndex) {
        throw new InpiProcessParserError(
          'UNEXPECTED_PETITION_ROW',
          'Linha de petição com quantidade insuficiente de células.',
        );
      }

      const protocolNumber = cells[protocolIndex] ?? '';
      const date = cells[dateIndex] ?? '';
      const service = cells[serviceIndex] ?? '';
      const client = cells[clientIndex] ?? '';
      if (
        !/^\d+$/.test(protocolNumber) ||
        !/^\d{2}\/\d{2}\/\d{4}$/.test(date) ||
        !service ||
        !client
      ) {
        throw new InpiProcessParserError(
          'UNEXPECTED_PETITION_ROW',
          `Linha de petição incompatível para o protocolo "${protocolNumber || 'desconhecido'}".`,
        );
      }

      return { protocolNumber, date, service, client };
    });
};

const parseDispatch = (value: string) => {
  const normalizedValue = normalizeText(value);
  if (!normalizedValue) {
    throw new InpiProcessParserError(
      'UNEXPECTED_PUBLICATION_ROW',
      'O despacho da publicação está vazio.',
    );
  }

  const codeMatch = normalizedValue.match(/^(\d+)\b/);
  if (!codeMatch?.[1]) {
    return { dispatchDescription: normalizedValue };
  }

  const dispatchCode = codeMatch[1];
  const remainingText = normalizeText(
    normalizedValue.slice(codeMatch[0].length),
  );
  if (!remainingText) {
    return { dispatchCode };
  }

  const descriptionMatch = remainingText.match(
    new RegExp(`^Descrição Despacho\\s+${dispatchCode}\\s+(.+)$`, 'i'),
  );
  if (!descriptionMatch?.[1]) {
    throw new InpiProcessParserError(
      'UNEXPECTED_PUBLICATION_ROW',
      `Conteúdo inesperado junto ao despacho ${dispatchCode}.`,
    );
  }

  return {
    dispatchCode,
    dispatchDescription: normalizeText(descriptionMatch[1]),
  };
};

const parsePublications = (rows: RowObservation[]): TrademarkPublication[] => {
  const requiredHeaders = [
    'RPI',
    'Data RPI',
    'Despacho',
    'Certificado',
    'Inteiro Teor',
    'Complemento do Despacho',
  ] as const;
  const header = findHeaderRow(
    rows,
    requiredHeaders,
    'INCOMPATIBLE_PUBLICATIONS_TABLE',
    'Tabela de publicações',
  );
  const indexes = new Map(
    requiredHeaders.map((name) => [name, header.cells.indexOf(name)]),
  );
  const maximumIndex = Math.max(...indexes.values());
  const publications: TrademarkPublication[] = [];

  for (const { cells } of rowsInSameTable(rows, header)) {
    if (!cells.some(Boolean)) {
      continue;
    }
    if (cells.length <= maximumIndex) {
      throw new InpiProcessParserError(
        'UNEXPECTED_PUBLICATION_ROW',
        `Linha de publicação com ${cells.length} células; eram necessárias ao menos ${maximumIndex + 1}.`,
      );
    }

    const valueFor = (headerName: (typeof requiredHeaders)[number]) => {
      const index = indexes.get(headerName);
      return index === undefined ? '' : (cells[index] ?? '');
    };
    const rpi = valueFor('RPI');
    const date = valueFor('Data RPI');
    const complement = valueFor('Complemento do Despacho');

    if (!/^\d+$/.test(rpi) || !/^\d{2}\/\d{2}\/\d{4}$/.test(date)) {
      throw new InpiProcessParserError(
        'UNEXPECTED_PUBLICATION_ROW',
        `Linha de publicação incompatível para a RPI "${rpi || 'desconhecida'}".`,
      );
    }

    publications.push({
      rpi,
      date,
      ...parseDispatch(valueFor('Despacho')),
      complement,
    });
  }

  return publications;
};

export const parseTrademarkProcessHtml = (
  html: string,
): TrademarkProcessDetail => {
  if (!html.trim()) {
    throw new InpiProcessParserError('EMPTY_HTML', 'O HTML do INPI está vazio.');
  }

  const $ = load(html);
  const rows = observeRows($);
  const processNumber = valueForLabel(
    rows,
    /^N[º°o]\s*do Processo:$/i,
    'PROCESS_NUMBER_NOT_FOUND',
    'o número do processo',
  );
  if (!/^\d{9}$/.test(processNumber)) {
    throw new InpiProcessParserError(
      'PROCESS_NUMBER_NOT_FOUND',
      'O número do processo possui formato inesperado.',
    );
  }

  const mark = valueForLabel(
    rows,
    /^Marca:$/i,
    'MARK_NOT_FOUND',
    'a marca',
  );
  const status = valueForLabel(
    rows,
    /^Situação:$/i,
    'INCOMPATIBLE_MAIN_BLOCK',
    'a situação',
  );
  const presentation = valueForLabel(
    rows,
    /^Apresentação:$/i,
    'INCOMPATIBLE_MAIN_BLOCK',
    'a apresentação',
  );
  const nature = valueForLabel(
    rows,
    /^Natureza:$/i,
    'INCOMPATIBLE_MAIN_BLOCK',
    'a natureza',
  );
  const holder = valueForLabel(
    rows,
    /^Titular\(1\):$/i,
    'INCOMPATIBLE_MAIN_BLOCK',
    'o titular',
  );
  const classes = parseClassification($, rows);
  const dates = parseDates(rows);
  const representative = parseRepresentative(rows);
  const petitions = parsePetitions(rows);
  const publications = parsePublications(rows);

  return {
    processNumber,
    mark,
    status,
    presentation,
    nature,
    holder,
    ...dates,
    ...(representative ? { representative } : {}),
    classes,
    petitions,
    publications,
  };
};
