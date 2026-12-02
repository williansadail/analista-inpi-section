import { CookieJar } from 'tough-cookie';

import { InpiHttpError } from '../errors/inpi-http.error.js';
import { INPI_HTML_CONTENT_TYPE, INPI_HTTP_URLS } from './inpi-http.constants.js';

export type InpiHttpTransport = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

const getSetCookieHeaders = (headers: Headers) => {
  const enhancedHeaders = headers as Headers & {
    getSetCookie?: () => string[];
  };

  if (typeof enhancedHeaders.getSetCookie === 'function') {
    return enhancedHeaders.getSetCookie();
  }

  const combinedHeader = headers.get('set-cookie');
  return combinedHeader ? [combinedHeader] : [];
};

export class InpiSession {
  readonly #cookieJar = new CookieJar();
  readonly #transport: InpiHttpTransport;
  #initialized = false;
  #initializationPromise: Promise<void> | undefined;

  public constructor(transport: InpiHttpTransport = fetch) {
    this.#transport = transport;
  }

  public async ensureAnonymousSession(): Promise<void> {
    if (this.#initialized) {
      return;
    }

    this.#initializationPromise ??= this.#initializeAnonymousSession();

    try {
      await this.#initializationPromise;
      this.#initialized = true;
    } catch (error) {
      this.#initializationPromise = undefined;
      await this.#cookieJar.removeAllCookies();

      if (error instanceof InpiHttpError) {
        throw error;
      }

      throw new InpiHttpError(
        'SESSION_INITIALIZATION_FAILED',
        'Não foi possível iniciar a sessão anônima do INPI.',
        { cause: error },
      );
    }
  }

  public async request(url: string, init: RequestInit = {}): Promise<Response> {
    if (!this.#initialized) {
      throw new InpiHttpError(
        'INVALID_SESSION',
        'A sessão anônima do INPI ainda não foi inicializada.',
      );
    }

    return this.#requestWithCookies(url, init);
  }

  async #initializeAnonymousSession(): Promise<void> {
    const homeResponse = await this.#requestWithCookies(INPI_HTTP_URLS.base);
    await this.#validateAndConsumeSessionStep(homeResponse, 'entrada do pePI');

    const cookies = await this.#cookieJar.getCookies(INPI_HTTP_URLS.base);
    if (cookies.length === 0) {
      throw new InpiHttpError(
        'SESSION_INITIALIZATION_FAILED',
        'O INPI não criou o cookie da sessão anônima.',
      );
    }

    const anonymousBody = new URLSearchParams({
      T_Login: '',
      T_Senha: '',
      action: 'login',
      Usuario: '',
    }).toString();
    const anonymousResponse = await this.#requestWithCookies(
      INPI_HTTP_URLS.anonymousLogin,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: anonymousBody,
      },
    );
    await this.#validateAndConsumeSessionStep(anonymousResponse, 'acesso anônimo');

    const trademarkEntryResponse = await this.#requestWithCookies(
      INPI_HTTP_URLS.trademarkEntry,
    );
    await this.#validateAndConsumeSessionStep(
      trademarkEntryResponse,
      'entrada da base de Marcas',
    );

    const searchFormResponse = await this.#requestWithCookies(
      INPI_HTTP_URLS.trademarkSearchForm,
    );
    await this.#validateAndConsumeSessionStep(
      searchFormResponse,
      'formulário de pesquisa de Marca',
    );
  }

  async #requestWithCookies(url: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookieHeader = await this.#cookieJar.getCookieString(url);

    if (cookieHeader) {
      headers.set('Cookie', cookieHeader);
    }

    let response: Response;
    try {
      response = await this.#transport(url, {
        ...init,
        headers,
        redirect: 'manual',
      });
    } catch (error) {
      throw new InpiHttpError('NETWORK_ERROR', 'Falha de rede ao acessar o INPI.', {
        cause: error,
      });
    }

    for (const setCookieHeader of getSetCookieHeaders(response.headers)) {
      await this.#cookieJar.setCookie(setCookieHeader, url);
    }

    return response;
  }

  async #validateAndConsumeSessionStep(
    response: Response,
    step: string,
  ): Promise<void> {
    if (response.status !== 200) {
      throw new InpiHttpError(
        'SESSION_INITIALIZATION_FAILED',
        `A etapa "${step}" da sessão anônima retornou HTTP ${response.status}.`,
        { status: response.status },
      );
    }

    const contentType = response.headers.get('content-type');
    if (!contentType?.toLowerCase().includes(INPI_HTML_CONTENT_TYPE)) {
      throw new InpiHttpError(
        'SESSION_INITIALIZATION_FAILED',
        `A etapa "${step}" retornou Content-Type incompatível.`,
      );
    }

    const body = await response.arrayBuffer();
    if (body.byteLength === 0) {
      throw new InpiHttpError(
        'SESSION_INITIALIZATION_FAILED',
        `A etapa "${step}" retornou uma resposta vazia.`,
      );
    }
  }
}
