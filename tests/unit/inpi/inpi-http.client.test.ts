import { readFile } from 'node:fs/promises';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { InpiHttpError } from '../../../src/inpi/errors/inpi-http.error.js';
import { InpiHttpClient } from '../../../src/inpi/http/inpi-http.client.js';
import { parseTrademarkProcessHtml } from '../../../src/inpi/parsers/trademark-process.parser.js';
import type {
  TrademarkSearchMode,
  TrademarkSearchPage,
} from '../../../src/inpi/types/trademark-search.types.js';

const fixtureUrl = new URL(
  '../../fixtures/inpi/trademark-search-results.html',
  import.meta.url,
);
const exactFixtureUrl = new URL(
  '../../fixtures/inpi/trademark-search-exact-results.html',
  import.meta.url,
);
const paginationPage1FixtureUrl = new URL(
  '../../fixtures/inpi/pagination/section-radical-page-1.html',
  import.meta.url,
);
const paginationPage2FixtureUrl = new URL(
  '../../fixtures/inpi/pagination/section-radical-page-2.html',
  import.meta.url,
);
const processDetailFixtureUrl = new URL(
  '../../fixtures/inpi/process-detail-section-816271577.html',
  import.meta.url,
);
const isoContentType = 'text/html;charset=ISO-8859-1';

let validHtml: string;
let exactHtml: string;
let paginationPage1Html: string;
let paginationPage2Html: string;
let processDetailHtml: string;

const htmlResponse = (
  html: string,
  options: {
    status?: number;
    contentType?: string;
    setCookie?: string;
  } = {},
) => {
  const headers = new Headers({
    'Content-Type': options.contentType ?? isoContentType,
  });
  if (options.setCookie) {
    headers.set('Set-Cookie', options.setCookie);
  }

  return new Response(Buffer.from(html, 'latin1'), {
    status: options.status ?? 200,
    headers,
  });
};

const successfulSessionResponses = () => [
  htmlResponse('<html><body>pePI</body></html>', {
    setCookie: 'JSESSIONID=unit-test-session; Path=/pePI; HttpOnly; Secure',
  }),
  htmlResponse('<html><body>Consulta Base de Dados do INPI</body></html>'),
  htmlResponse('<html><body>Base Marcas</body></html>'),
  htmlResponse('<html><body>Pesquisa de Marca</body></html>'),
];

const createTransport = (responses: Response[]) => {
  const queue = [...responses];
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    const response = queue.shift();
    if (!response) {
      throw new Error('O transporte fake recebeu uma chamada inesperada.');
    }

    return response;
  });
};

const createGatedTransport = (
  responses: Response[],
  blockedCallIndex: number,
) => {
  const queue = [...responses];
  let callIndex = 0;
  let releaseGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  const transport = vi.fn(async (_url: string, _init?: RequestInit) => {
    const currentCallIndex = callIndex;
    callIndex += 1;
    const response = queue.shift();
    if (!response) {
      throw new Error('O transporte fake recebeu uma chamada inesperada.');
    }
    if (currentCallIndex === blockedCallIndex) {
      await gate;
    }

    return response;
  });

  return { transport, releaseGate };
};

const expectHttpError = async (
  operation: () => Promise<unknown>,
  expectedCode: InpiHttpError['code'],
) => {
  await expect(operation()).rejects.toMatchObject({
    name: 'InpiHttpError',
    code: expectedCode,
  });
};

beforeAll(async () => {
  [validHtml, exactHtml, paginationPage1Html, paginationPage2Html, processDetailHtml] =
    await Promise.all([
    readFile(fixtureUrl, 'utf8'),
    readFile(exactFixtureUrl, 'utf8'),
    readFile(paginationPage1FixtureUrl, 'utf8'),
    readFile(paginationPage2FixtureUrl, 'utf8'),
    readFile(processDetailFixtureUrl, 'utf8'),
  ]);
});

describe('InpiHttpClient', () => {
  it('executa uma pesquisa Radical e retorna o resultado estruturado', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(paginationPage2Html),
    ]);
    const client = new InpiHttpClient({ transport });

    const response = await client.searchTrademark({
      mark: ' SECTION ',
      mode: 'radical',
    });

    expect(response).toMatchObject({
      query: { mark: 'SECTION', mode: 'radical' },
      totalResults: 27,
      totalPages: 2,
    });
    expect(response.results).toHaveLength(27);
    expect(response.results[0]?.processNumber).toBe('816271577');
    expect(response.results[6]?.holder).toContain('COMÉRCIO');
    expect(response.results[19]?.processNumber).toBe('909748985');
    expect(response.results[20]?.processNumber).toBe('911368191');
    expect(response.results.at(-1)?.processNumber).toBe('937574236');
    expect(transport).toHaveBeenCalledTimes(6);

    const searchCall = transport.mock.calls[4];
    expect(searchCall?.[0]).toBe(
      'https://busca.inpi.gov.br/pePI/servlet/MarcasServletController',
    );
    const requestInit = searchCall?.[1];
    const requestParameters = new URLSearchParams(String(requestInit?.body));
    expect(Object.fromEntries(requestParameters)).toMatchObject({
      buscaExata: 'nao',
      txt: 'Pesquisa Radical',
      marca: 'SECTION',
      classeInter: '',
      registerPerPage: '20',
      botao: ' pesquisar » ',
      Action: 'searchMarca',
      tipoPesquisa: 'BY_MARCA_CLASSIF_BASICA',
    });
    expect(new Headers(requestInit?.headers).has('Cookie')).toBe(true);

    const paginationCall = transport.mock.calls[5];
    expect(paginationCall?.[0]).toBe(
      'https://busca.inpi.gov.br/pePI/servlet/MarcasServletController?Action=nextPageMarca&page=2',
    );
    expect(paginationCall?.[1]?.method).toBe('GET');
    expect(paginationCall?.[1]?.body).toBeUndefined();
    expect(new Headers(paginationCall?.[1]?.headers).has('Cookie')).toBe(true);
  });

  it('gera erro para status HTTP inesperado na pesquisa', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse('<html><body>indisponível</body></html>', { status: 503 }),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'UNEXPECTED_HTTP_STATUS',
    );
  });

  it('gera erro para Content-Type incompatível', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse('{"unexpected":true}', { contentType: 'application/json' }),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'UNEXPECTED_CONTENT_TYPE',
    );
  });

  it('gera erro para resposta vazia', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(''),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'EMPTY_RESPONSE',
    );
  });

  it('gera erro para charset não suportado', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(validHtml, { contentType: 'text/html;charset=UTF-8' }),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'UNSUPPORTED_CHARSET',
    );
  });

  it('gera erro controlado quando a sessão anônima não pode ser criada', async () => {
    const transport = createTransport([
      htmlResponse('<html><body>indisponível</body></html>', { status: 500 }),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'SESSION_INITIALIZATION_FAILED',
    );
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('executa uma pesquisa Exata com o payload observado', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });

    const response = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });

    expect(response).toMatchObject({
      query: { mark: 'SECTION', mode: 'exact' },
      totalResults: 3,
      totalPages: 1,
    });
    expect(response.results).toHaveLength(3);
    expect(transport).toHaveBeenCalledTimes(5);
    const searchCall = transport.mock.calls[4];
    const requestParameters = new URLSearchParams(
      String(searchCall?.[1]?.body),
    );
    expect(Object.fromEntries(requestParameters)).toMatchObject({
      buscaExata: 'sim',
      txt: '',
      marca: 'SECTION',
      classeInter: '',
      registerPerPage: '20',
      botao: ' pesquisar » ',
      Action: 'searchMarca',
      tipoPesquisa: 'BY_MARCA_CLASSIF_BASICA',
    });
  });

  it('rejeita a segunda de duas buscas simultâneas na mesma instância', async () => {
    const { transport, releaseGate } = createGatedTransport(
      [...successfulSessionResponses(), htmlResponse(exactHtml)],
      0,
    );
    const client = new InpiHttpClient({ transport });

    const firstSearch = client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'exact' }),
      'CONCURRENT_OPERATION_NOT_SUPPORTED',
    );
    releaseGate();

    await expect(firstSearch).resolves.toMatchObject({
      query: { mark: 'SECTION', mode: 'exact' },
      totalResults: 3,
    });
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it('rejeita detalhe concorrente enquanto uma nova busca está em andamento', async () => {
    const { transport, releaseGate } = createGatedTransport(
      [
        ...successfulSessionResponses(),
        htmlResponse(exactHtml),
        htmlResponse(exactHtml),
      ],
      5,
    );
    const client = new InpiHttpClient({ transport });
    const initialSearch = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const oldResult = initialSearch.results[0];
    if (!oldResult) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    const activeSearch = client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    await expectHttpError(
      () => client.getTrademarkProcess(oldResult),
      'CONCURRENT_OPERATION_NOT_SUPPORTED',
    );
    releaseGate();
    await activeSearch;

    await expectHttpError(
      () => client.getTrademarkProcess(oldResult),
      'STALE_SEARCH_RESULT',
    );
    expect(transport).toHaveBeenCalledTimes(6);
  });

  it('permite operações simultâneas em instâncias independentes', async () => {
    const first = createGatedTransport(
      [...successfulSessionResponses(), htmlResponse(exactHtml)],
      0,
    );
    const second = createGatedTransport(
      [...successfulSessionResponses(), htmlResponse(exactHtml)],
      0,
    );
    const clientA = new InpiHttpClient({ transport: first.transport });
    const clientB = new InpiHttpClient({ transport: second.transport });

    const searchA = clientA.searchTrademark({ mark: 'SECTION', mode: 'exact' });
    const searchB = clientB.searchTrademark({ mark: 'SECTION', mode: 'exact' });
    first.releaseGate();
    second.releaseGate();

    const [resultA, resultB] = await Promise.all([searchA, searchB]);
    expect(resultA.totalResults).toBe(3);
    expect(resultB.totalResults).toBe(3);
    expect(first.transport).toHaveBeenCalledTimes(5);
    expect(second.transport).toHaveBeenCalledTimes(5);
  });

  it('permite uma nova busca após a operação anterior concluir', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });

    await client.searchTrademark({ mark: 'SECTION', mode: 'exact' });
    const secondSearch = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });

    expect(secondSearch.totalResults).toBe(3);
    expect(transport).toHaveBeenCalledTimes(6);
  });

  it('libera a proteção interna quando uma operação falha', async () => {
    const transport = createTransport([
      htmlResponse('<html><body>indisponível</body></html>', { status: 503 }),
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'exact' }),
      'SESSION_INITIALIZATION_FAILED',
    );

    const recoveredSearch = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    expect(recoveredSearch.totalResults).toBe(3);
    expect(transport).toHaveBeenCalledTimes(6);
  });

  it('rejeita uma modalidade desconhecida antes de iniciar uma sessão', async () => {
    const transport = createTransport([]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () =>
        client.searchTrademark({
          mark: 'SECTION',
          mode: 'prefix' as TrademarkSearchMode,
        }),
      'UNSUPPORTED_SEARCH_MODE',
    );
    expect(transport).not.toHaveBeenCalled();
  });

  it('detecta quando o servidor devolve a tela de login na pesquisa', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse('<html><body><form name="F_LoginCliente"></form></body></html>'),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'INVALID_SESSION',
    );
  });

  it('detecta processo duplicado entre páginas', async () => {
    const duplicatedPage2 = paginationPage2Html.replace(
      '911368191',
      '816271577',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(duplicatedPage2),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'DUPLICATE_PROCESS_NUMBER',
    );
  });

  it('detecta página ausente durante a sequência', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'NETWORK_ERROR',
    );
  });

  it('detecta número de página inesperado', async () => {
    const unexpectedPage = paginationPage2Html.replace(
      'Mostrando página 2 de 2.',
      'Mostrando página 1 de 2.',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(unexpectedPage),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'PAGINATION_PAGE_MISMATCH',
    );
  });

  it('detecta metadados divergentes entre páginas', async () => {
    const changedPage2 = paginationPage2Html.replace(
      'Foram encontrados 27 processos',
      'Foram encontrados 28 processos',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(changedPage2),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'PAGINATION_METADATA_MISMATCH',
    );
  });

  it('detecta total consolidado incompatível', async () => {
    const page1WithChangedTotal = paginationPage1Html.replace(
      'Foram encontrados 27 processos',
      'Foram encontrados 28 processos',
    );
    const page2WithChangedTotal = paginationPage2Html.replace(
      'Foram encontrados 27 processos',
      'Foram encontrados 28 processos',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(page1WithChangedTotal),
      htmlResponse(page2WithChangedTotal),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'RESULT_COUNT_MISMATCH',
    );
  });

  it('propaga mudança incompatível no formato da paginação', async () => {
    const changedPagination = paginationPage2Html.replace(
      'Mostrando página 2 de 2.',
      'Página atual: segunda.',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(changedPagination),
    ]);
    const client = new InpiHttpClient({ transport });

    await expect(
      client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
    ).rejects.toMatchObject({
      name: 'InpiParserError',
      code: 'PAGINATION_NOT_FOUND',
    });
  });

  it('gera erro para falha HTTP na página 2', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse('<html><body>indisponível</body></html>', { status: 503 }),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'UNEXPECTED_HTTP_STATUS',
    );
  });

  it('detecta sessão inválida na página 2', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse('<html><body><form name="F_LoginCliente"></form></body></html>'),
    ]);
    const client = new InpiHttpClient({ transport });

    await expectHttpError(
      () => client.searchTrademark({ mark: 'SECTION', mode: 'radical' }),
      'INVALID_SESSION',
    );
  });

  it('entrega ao parser uma string Unicode corretamente decodificada', async () => {
    const decodedHtml = '<html><body>Situação: COMÉRCIO E CONFECÇÕES</body></html>';
    const expectedPage: TrademarkSearchPage = {
      query: { mark: 'SECTION', mode: 'radical' },
      totalResults: 1,
      currentPage: 1,
      totalPages: 1,
      resultsOnPage: 1,
      results: [
        {
          processNumber: '000000001',
          priority: '01/01/2000',
          mark: 'SECTION',
          status: 'Situação válida',
          holder: 'COMÉRCIO E CONFECÇÕES',
          class: 'NCL(1) 01',
        },
      ],
    };
    const parser = vi.fn(() => expectedPage);
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(decodedHtml),
    ]);
    const client = new InpiHttpClient({ transport, parser });

    const response = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'radical',
    });

    expect(parser).toHaveBeenCalledWith(
      expect.stringContaining('Situação: COMÉRCIO E CONFECÇÕES'),
      { mark: 'SECTION', mode: 'radical' },
    );
    expect(response).toEqual({
      query: expectedPage.query,
      totalResults: expectedPage.totalResults,
      totalPages: expectedPage.totalPages,
      results: expectedPage.results,
    });
  });

  it('obtém o detalhe de um resultado ativo usando o CodPedido interno e a mesma sessão', async () => {
    const processParser = vi.fn(parseTrademarkProcessHtml);
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(paginationPage1Html),
      htmlResponse(paginationPage2Html),
      htmlResponse(processDetailHtml, {
        setCookie: 'JSESSIONID=unit-test-session; Path=/pePI; HttpOnly; Secure',
      }),
    ]);
    const client = new InpiHttpClient({ transport, processParser });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'radical',
    });
    const result = search.results[0];
    expect(result).toBeDefined();
    if (!result) {
      throw new Error('A pesquisa fake não retornou o primeiro resultado.');
    }

    expect(result).toEqual({
      processNumber: '816271577',
      priority: '21/06/1991',
      mark: 'SECTION',
      status: 'Arquivado',
      holder: 'STAGIO CALCADOS LIMITADA',
      class: '25 : 10',
    });
    expect(result).not.toHaveProperty('CodPedido');
    expect(result).not.toHaveProperty('internalId');

    const detail = await client.getTrademarkProcess(result);

    expect(detail).toMatchObject({
      processNumber: '816271577',
      mark: 'SECTION',
      status: 'Arquivado',
      holder: 'STAGIO CALCADOS LIMITADA',
      petitions: [],
      classes: [
        {
          code: '25',
          system: 'national',
        },
      ],
    });
    expect(processParser).toHaveBeenCalledTimes(1);
    expect(processParser).toHaveBeenCalledWith(
      expect.stringContaining('Roupas e acessórios do vestuário'),
    );
    expect(transport).toHaveBeenCalledTimes(7);
    const detailCall = transport.mock.calls[6];
    expect(detailCall?.[0]).toBe(
      'https://busca.inpi.gov.br/pePI/servlet/MarcasServletController?Action=detail&CodPedido=627117',
    );
    expect(detailCall?.[1]?.method).toBe('GET');
    expect(new Headers(detailCall?.[1]?.headers).has('Cookie')).toBe(true);
  });

  it('invalida um resultado antigo antes do GET quando uma nova pesquisa começa', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });
    const firstSearch = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const oldResult = firstSearch.results[0];
    if (!oldResult) {
      throw new Error('A primeira pesquisa fake não retornou resultado.');
    }

    await client.searchTrademark({ mark: 'SECTION', mode: 'exact' });

    await expectHttpError(
      () => client.getTrademarkProcess(oldResult),
      'STALE_SEARCH_RESULT',
    );
    expect(transport).toHaveBeenCalledTimes(6);
  });

  it('rejeita objeto fabricado mesmo quando todos os campos públicos coincidem', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const activeResult = search.results[0];
    if (!activeResult) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    await expectHttpError(
      () => client.getTrademarkProcess({ ...activeResult }),
      'UNKNOWN_SEARCH_RESULT',
    );
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it('rejeita resultado ativo que foi alterado depois da pesquisa', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const activeResult = search.results[0];
    if (!activeResult) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }
    activeResult.mark = 'ALTERADA';

    await expectHttpError(
      () => client.getTrademarkProcess(activeResult),
      'UNKNOWN_SEARCH_RESULT',
    );
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it('rejeita resultado criado por outra instância antes de iniciar sessão', async () => {
    const sourceTransport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
    ]);
    const sourceClient = new InpiHttpClient({ transport: sourceTransport });
    const search = await sourceClient.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const foreignResult = search.results[0];
    if (!foreignResult) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }
    const targetTransport = createTransport([]);
    const targetClient = new InpiHttpClient({ transport: targetTransport });

    await expectHttpError(
      () => targetClient.getTrademarkProcess(foreignResult),
      'UNKNOWN_SEARCH_RESULT',
    );
    expect(targetTransport).not.toHaveBeenCalled();
  });

  it('detecta detalhe pertencente a outro processNumber', async () => {
    const mismatchedDetail = processDetailHtml.replace(
      '816271577',
      '999999999',
    );
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      htmlResponse(mismatchedDetail),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const result = search.results[0];
    if (!result) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    await expectHttpError(
      () => client.getTrademarkProcess(result),
      'PROCESS_DETAIL_MISMATCH',
    );
  });

  it.each([
    {
      description: 'status HTTP inesperado',
      response: () => htmlResponse('<html><body>indisponível</body></html>', { status: 503 }),
      code: 'UNEXPECTED_HTTP_STATUS' as const,
    },
    {
      description: 'Content-Type incompatível',
      response: () => htmlResponse('{"unexpected":true}', { contentType: 'application/json' }),
      code: 'UNEXPECTED_CONTENT_TYPE' as const,
    },
    {
      description: 'charset incompatível',
      response: () => htmlResponse(processDetailHtml, { contentType: 'text/html;charset=UTF-8' }),
      code: 'UNSUPPORTED_CHARSET' as const,
    },
    {
      description: 'resposta vazia',
      response: () => htmlResponse(''),
      code: 'EMPTY_RESPONSE' as const,
    },
  ])('gera erro para $description no detalhe', async ({ response, code }) => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      response(),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const result = search.results[0];
    if (!result) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    await expectHttpError(() => client.getTrademarkProcess(result), code);
  });

  it('rejeita HTML 200 que não contém semanticamente um detalhe', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      htmlResponse('<html><head><title>INPI</title></head><body>Consulta Base</body></html>'),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const result = search.results[0];
    if (!result) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    await expectHttpError(
      () => client.getTrademarkProcess(result),
      'INVALID_PROCESS_DETAIL',
    );
  });

  it('detecta tela de login devolvida durante o detalhe', async () => {
    const transport = createTransport([
      ...successfulSessionResponses(),
      htmlResponse(exactHtml),
      htmlResponse('<html><body><form name="F_LoginCliente"></form></body></html>'),
    ]);
    const client = new InpiHttpClient({ transport });
    const search = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'exact',
    });
    const result = search.results[0];
    if (!result) {
      throw new Error('A pesquisa fake não retornou resultado.');
    }

    await expectHttpError(
      () => client.getTrademarkProcess(result),
      'INVALID_SESSION',
    );
  });
});
