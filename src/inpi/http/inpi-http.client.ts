import { InpiHttpError } from '../errors/inpi-http.error.js';
import { InpiProcessParserError } from '../errors/inpi-process-parser.error.js';
import { parseTrademarkProcessHtml } from '../parsers/trademark-process.parser.js';
import {
  getTrademarkSearchResultInternalMetadata,
  parseTrademarkSearchHtml,
} from '../parsers/trademark-search.parser.js';
import type { TrademarkProcessDetail } from '../types/trademark-process.types.js';
import type {
  TrademarkSearchPage,
  TrademarkSearchQuery,
  TrademarkSearchResponse,
  TrademarkSearchResult,
} from '../types/trademark-search.types.js';
import {
  INPI_HTML_CHARSET,
  INPI_HTML_CONTENT_TYPE,
  INPI_COMMON_SEARCH_PARAMETERS,
  INPI_HTTP_URLS,
  INPI_PAGINATION_PARAMETERS,
  INPI_SEARCH_MODE_PARAMETERS,
} from './inpi-http.constants.js';
import { InpiSession, type InpiHttpTransport } from './inpi-session.js';

type TrademarkSearchParser = (
  html: string,
  query: TrademarkSearchQuery,
) => TrademarkSearchPage;

type TrademarkProcessParser = (html: string) => TrademarkProcessDetail;

type SessionOperation = 'searchTrademark' | 'getTrademarkProcess';

interface ActiveSearchResultBinding {
  codPedido: string;
  generation: number;
  result: TrademarkSearchResult;
  snapshot: TrademarkSearchResult;
}

export interface InpiHttpClientDependencies {
  transport?: InpiHttpTransport;
  parser?: TrademarkSearchParser;
  processParser?: TrademarkProcessParser;
}

const extractCharset = (contentType: string) =>
  contentType.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]?.toLowerCase();

export class InpiHttpClient {
  readonly #session: InpiSession;
  readonly #parser: TrademarkSearchParser;
  readonly #processParser: TrademarkProcessParser;
  readonly #knownResultGenerations = new WeakMap<
    TrademarkSearchResult,
    number
  >();
  readonly #activeResults = new Map<string, ActiveSearchResultBinding>();
  #searchGeneration = 0;
  #activeOperation: SessionOperation | undefined;

  public constructor(dependencies: InpiHttpClientDependencies = {}) {
    this.#session = new InpiSession(dependencies.transport);
    this.#parser = dependencies.parser ?? parseTrademarkSearchHtml;
    this.#processParser = dependencies.processParser ?? parseTrademarkProcessHtml;
  }

  public async searchTrademark(
    query: TrademarkSearchQuery,
  ): Promise<TrademarkSearchResponse> {
    return this.#runSessionOperation('searchTrademark', () =>
      this.#searchTrademark(query),
    );
  }

  async #searchTrademark(
    query: TrademarkSearchQuery,
  ): Promise<TrademarkSearchResponse> {
    const normalizedQuery: TrademarkSearchQuery = {
      ...query,
      mark: query.mark.trim(),
    };

    if (!normalizedQuery.mark) {
      throw new InpiHttpError(
        'INVALID_QUERY',
        'A marca da consulta não pode estar vazia.',
      );
    }

    const requestedMode: string = normalizedQuery.mode;
    if (!Object.hasOwn(INPI_SEARCH_MODE_PARAMETERS, requestedMode)) {
      throw new InpiHttpError(
        'UNSUPPORTED_SEARCH_MODE',
        `A modalidade "${requestedMode}" não é suportada.`,
      );
    }
    const modeParameters =
      INPI_SEARCH_MODE_PARAMETERS[
        requestedMode as keyof typeof INPI_SEARCH_MODE_PARAMETERS
      ];

    const searchGeneration = this.#searchGeneration + 1;
    this.#searchGeneration = searchGeneration;
    this.#activeResults.clear();

    await this.#session.ensureAnonymousSession();

    const requestBody = new URLSearchParams({
      buscaExata: modeParameters.buscaExata,
      txt: modeParameters.txt,
      marca: normalizedQuery.mark,
      classeInter: INPI_COMMON_SEARCH_PARAMETERS.classeInter,
      registerPerPage: INPI_COMMON_SEARCH_PARAMETERS.registerPerPage,
      botao: INPI_COMMON_SEARCH_PARAMETERS.botao,
      Action: INPI_COMMON_SEARCH_PARAMETERS.Action,
      tipoPesquisa: INPI_COMMON_SEARCH_PARAMETERS.tipoPesquisa,
    }).toString();

    const firstResponse = await this.#session.request(INPI_HTTP_URLS.trademarkSearch, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: requestBody,
    });
    const firstPage = await this.#parseSearchPage(
      firstResponse,
      normalizedQuery,
      'página 1',
    );

    if (firstPage.currentPage !== 1) {
      throw new InpiHttpError(
        'PAGINATION_PAGE_MISMATCH',
        `A primeira resposta da pesquisa informou a página ${firstPage.currentPage}.`,
      );
    }

    const results: TrademarkSearchResult[] = [];
    const internalIds = new Map<string, string>();
    const processNumbers = new Set<string>();
    const appendPageResults = (page: TrademarkSearchPage) => {
      for (const result of page.results) {
        if (processNumbers.has(result.processNumber)) {
          throw new InpiHttpError(
            'DUPLICATE_PROCESS_NUMBER',
            `O processo ${result.processNumber} apareceu mais de uma vez na paginação.`,
          );
        }

        processNumbers.add(result.processNumber);
        results.push(result);

        const metadata = getTrademarkSearchResultInternalMetadata(result);
        if (metadata) {
          internalIds.set(result.processNumber, metadata.codPedido);
        }
      }
    };

    appendPageResults(firstPage);

    for (
      let expectedPage = 2;
      expectedPage <= firstPage.totalPages;
      expectedPage += 1
    ) {
      const paginationUrl = new URL(INPI_HTTP_URLS.trademarkSearch);
      paginationUrl.searchParams.set(
        'Action',
        INPI_PAGINATION_PARAMETERS.Action,
      );
      paginationUrl.searchParams.set('page', String(expectedPage));

      const pageResponse = await this.#session.request(paginationUrl.href, {
        method: 'GET',
      });
      const page = await this.#parseSearchPage(
        pageResponse,
        normalizedQuery,
        `página ${expectedPage}`,
      );

      if (page.currentPage !== expectedPage) {
        throw new InpiHttpError(
          'PAGINATION_PAGE_MISMATCH',
          `Era esperada a página ${expectedPage}, mas o INPI informou a página ${page.currentPage}.`,
        );
      }
      if (
        page.totalPages !== firstPage.totalPages ||
        page.totalResults !== firstPage.totalResults
      ) {
        throw new InpiHttpError(
          'PAGINATION_METADATA_MISMATCH',
          `A página ${expectedPage} apresentou totais diferentes da primeira página.`,
        );
      }

      appendPageResults(page);
    }

    if (results.length !== firstPage.totalResults) {
      throw new InpiHttpError(
        'RESULT_COUNT_MISMATCH',
        `A paginação consolidou ${results.length} resultados, mas o INPI informou ${firstPage.totalResults}.`,
      );
    }

    if (this.#searchGeneration !== searchGeneration) {
      throw new InpiHttpError(
        'STALE_SEARCH_RESULT',
        'A pesquisa foi substituída por outra chamada na mesma instância.',
      );
    }

    for (const result of results) {
      const codPedido = internalIds.get(result.processNumber);
      if (!codPedido) {
        continue;
      }
      const binding: ActiveSearchResultBinding = {
        codPedido,
        generation: searchGeneration,
        result,
        snapshot: { ...result },
      };
      this.#activeResults.set(result.processNumber, binding);
      this.#knownResultGenerations.set(result, searchGeneration);
    }

    return {
      query: normalizedQuery,
      totalResults: firstPage.totalResults,
      totalPages: firstPage.totalPages,
      results,
    };
  }

  public async getTrademarkProcess(
    result: TrademarkSearchResult,
  ): Promise<TrademarkProcessDetail> {
    return this.#runSessionOperation('getTrademarkProcess', () =>
      this.#getTrademarkProcess(result),
    );
  }

  async #getTrademarkProcess(
    result: TrademarkSearchResult,
  ): Promise<TrademarkProcessDetail> {
    const knownGeneration =
      typeof result === 'object' && result !== null
        ? this.#knownResultGenerations.get(result)
        : undefined;
    if (knownGeneration === undefined) {
      throw new InpiHttpError(
        'UNKNOWN_SEARCH_RESULT',
        'O resultado não pertence a uma pesquisa desta instância do cliente.',
      );
    }
    if (knownGeneration !== this.#searchGeneration) {
      throw new InpiHttpError(
        'STALE_SEARCH_RESULT',
        'O resultado pertence a uma pesquisa anterior e não está mais associado à pesquisa ativa da sessão.',
      );
    }

    const binding = this.#activeResults.get(result.processNumber);
    if (
      !binding ||
      binding.generation !== this.#searchGeneration ||
      binding.result !== result ||
      !this.#sameSearchResult(binding.snapshot, result)
    ) {
      throw new InpiHttpError(
        'UNKNOWN_SEARCH_RESULT',
        'O resultado não corresponde ao snapshot registrado na pesquisa ativa.',
      );
    }

    const detailUrl = new URL(INPI_HTTP_URLS.trademarkSearch);
    detailUrl.searchParams.set('Action', 'detail');
    detailUrl.searchParams.set('CodPedido', binding.codPedido);
    const response = await this.#session.request(detailUrl.href, {
      method: 'GET',
    });
    const html = await this.#decodeHtmlResponse(response, 'detalhe do processo');

    let detail: TrademarkProcessDetail;
    try {
      detail = this.#processParser(html);
    } catch (error) {
      if (error instanceof InpiProcessParserError) {
        throw new InpiHttpError(
          'INVALID_PROCESS_DETAIL',
          'O INPI não devolveu um detalhe de processo semanticamente válido.',
          { cause: error },
        );
      }
      throw error;
    }

    if (detail.processNumber !== result.processNumber) {
      throw new InpiHttpError(
        'PROCESS_DETAIL_MISMATCH',
        `O detalhe retornado pertence ao processo ${detail.processNumber}, não ao processo ${result.processNumber}.`,
      );
    }

    return detail;
  }

  async #runSessionOperation<T>(
    operation: SessionOperation,
    execute: () => Promise<T>,
  ): Promise<T> {
    if (this.#activeOperation) {
      throw new InpiHttpError(
        'CONCURRENT_OPERATION_NOT_SUPPORTED',
        `A operação "${operation}" não pode iniciar enquanto "${this.#activeOperation}" está em andamento nesta instância.`,
      );
    }

    this.#activeOperation = operation;
    try {
      return await execute();
    } finally {
      this.#activeOperation = undefined;
    }
  }

  async #parseSearchPage(
    response: Response,
    query: TrademarkSearchQuery,
    context: string,
  ): Promise<TrademarkSearchPage> {
    const html = await this.#decodeHtmlResponse(response, context);
    return this.#parser(html, query);
  }

  async #decodeHtmlResponse(
    response: Response,
    context: string,
  ): Promise<string> {
    if (response.status !== 200) {
      throw new InpiHttpError(
        'UNEXPECTED_HTTP_STATUS',
        `O contexto "${context}" retornou HTTP ${response.status}.`,
        { status: response.status },
      );
    }

    const contentType = response.headers.get('content-type');
    if (!contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE)) {
      throw new InpiHttpError(
        'UNEXPECTED_CONTENT_TYPE',
        `O contexto "${context}" retornou Content-Type incompatível: ${contentType ?? 'ausente'}.`,
      );
    }

    const charset = extractCharset(contentType);
    if (charset !== INPI_HTML_CHARSET) {
      throw new InpiHttpError(
        'UNSUPPORTED_CHARSET',
        `O charset "${charset ?? 'ausente'}" não é suportado no contexto "${context}".`,
      );
    }

    const responseBytes = await response.arrayBuffer();
    if (responseBytes.byteLength === 0) {
      throw new InpiHttpError(
        'EMPTY_RESPONSE',
        `O contexto "${context}" retornou uma resposta vazia.`,
      );
    }

    const html = new TextDecoder(INPI_HTML_CHARSET).decode(responseBytes);
    if (!html.trim()) {
      throw new InpiHttpError(
        'EMPTY_RESPONSE',
        `O contexto "${context}" retornou somente conteúdo vazio.`,
      );
    }

    if (/name\s*=\s*(?:["']F_LoginCliente["']|F_LoginCliente\b)/i.test(html)) {
      throw new InpiHttpError(
        'INVALID_SESSION',
        `O INPI devolveu a tela de login no contexto "${context}".`,
      );
    }

    return html;
  }

  #sameSearchResult(
    expected: TrademarkSearchResult,
    received: TrademarkSearchResult,
  ) {
    return (
      expected.processNumber === received.processNumber &&
      expected.priority === received.priority &&
      expected.mark === received.mark &&
      expected.status === received.status &&
      expected.holder === received.holder &&
      expected.class === received.class
    );
  }
}
