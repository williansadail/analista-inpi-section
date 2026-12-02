import { once } from 'node:events';
import type { Server } from 'node:http';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  InpiHttpError,
  TrademarkApplicationError,
  type AnalyzeTrademarkApplicationInput,
  type TrademarkAnalysisApplication,
} from '../../../src/index.js';
import { createLocalUiServer } from '../../../src/local-ui/local-ui-server.js';
import type { LocalUiLogger } from '../../../src/local-ui/local-ui.types.js';
import { buildLocalUiResult } from '../../support/local-ui-fixture.js';

describe('createLocalUiServer', () => {
  let server: Server;
  let baseUrl: string;
  let analyze: ReturnType<typeof vi.fn<TrademarkAnalysisApplication['analyze']>>;
  let logError: ReturnType<typeof vi.fn<LocalUiLogger['error']>>;

  beforeEach(async () => {
    analyze = vi.fn<TrademarkAnalysisApplication['analyze']>(async (input) => {
      if (typeof input?.mark !== 'string' || input.mark.trim().length === 0) {
        throw new TrademarkApplicationError(
          'INVALID_MARK',
          'A marca deve ser uma string não vazia.',
        );
      }
      if (
        input.enrichmentLimit !== undefined &&
        (!Number.isInteger(input.enrichmentLimit) ||
          input.enrichmentLimit < 1 ||
          input.enrichmentLimit > 3)
      ) {
        throw new TrademarkApplicationError(
          'INVALID_ENRICHMENT_LIMIT',
          'O limite de enriquecimento deve ser um inteiro entre 1 e 3.',
        );
      }
      return buildLocalUiResult(input.mark.trim());
    });
    logError = vi.fn();
    server = createLocalUiServer({
      application: { analyze },
      logger: { error: logError },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Servidor de teste sem endereço TCP.');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    server.close();
    await once(server, 'close');
  });

  const post = (
    body: unknown,
    headers: Record<string, string> = { 'Content-Type': 'application/json' },
  ) =>
    fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('serve a interface principal em HTML', async () => {
    const response = await fetch(baseUrl);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'text/html; charset=utf-8',
    );
    expect(body).toContain('Análise preliminar de marca');
    expect(body.toLowerCase()).toContain('analisar marca');
  });

  it('checks process health without invoking INPI or the analysis provider', async () => {
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(analyze).not.toHaveBeenCalled();
  });

  it('serve JavaScript e CSS com content-types corretos', async () => {
    const [script, styles] = await Promise.all([
      fetch(`${baseUrl}/app.js`),
      fetch(`${baseUrl}/styles.css`),
    ]);

    expect(script.headers.get('content-type')).toBe(
      'text/javascript; charset=utf-8',
    );
    expect(styles.headers.get('content-type')).toBe('text/css; charset=utf-8');
  });

  it('executa POST válido e retorna JSON sanitizado', async () => {
    const response = await post({
      mark: 'ALPHA',
      businessDescription: 'Ensino digital',
      enrichmentLimit: 1,
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'application/json; charset=utf-8',
    );
    expect(body).toEqual(buildLocalUiResult('ALPHA'));
  });

  it('encaminha o input integralmente para application.analyze', async () => {
    const input: AnalyzeTrademarkApplicationInput = {
      mark: 'ALPHA',
      businessDescription: 'Ensino digital',
      enrichmentLimit: 2,
    };

    await post(input);

    expect(analyze).toHaveBeenCalledWith(input);
  });

  it('chama application.analyze exatamente uma vez por request', async () => {
    await post({ mark: 'ALPHA', enrichmentLimit: 1 });

    expect(analyze).toHaveBeenCalledTimes(1);
  });

  it('rejeita JSON inválido sem chamar a aplicação', async () => {
    const response = await post('{invalid');
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'O corpo da requisição não contém JSON válido.',
      },
    });
    expect(analyze).not.toHaveBeenCalled();
  });

  it('rejeita content-type incompatível', async () => {
    const response = await post('{"mark":"ALPHA"}', {
      'Content-Type': 'text/plain',
    });

    expect(response.status).toBe(415);
    expect(analyze).not.toHaveBeenCalled();
  });

  it('traduz marca vazia para HTTP 400', async () => {
    const response = await post({ mark: '   ', enrichmentLimit: 1 });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe('INVALID_MARK');
    expect(body).not.toHaveProperty('stack');
  });

  it.each([0, 4, 1.5])(
    'traduz enrichmentLimit inválido para HTTP 400: %s',
    async (enrichmentLimit) => {
      const response = await post({ mark: 'ALPHA', enrichmentLimit });
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.error.code).toBe('INVALID_ENRICHMENT_LIMIT');
    },
  );

  it('traduz falha externa para HTTP 502 sem detalhes internos', async () => {
    analyze.mockRejectedValue(
      new InpiHttpError('NETWORK_ERROR', 'Detalhe interno do INPI.'),
    );

    const response = await post({ mark: 'ALPHA', enrichmentLimit: 1 });
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body).toEqual({
      error: {
        code: 'EXTERNAL_SERVICE_ERROR',
        message:
          'Não foi possível concluir a análise devido a uma dependência externa.',
      },
    });
    expect(logError).toHaveBeenCalledWith({
      category: 'external',
      code: 'DEPENDENCY_FAILURE',
    });
  });

  it('traduz erro inesperado para HTTP 500 sem stack ou segredo', async () => {
    const secret = 'server-side-secret';
    analyze.mockRejectedValue(new Error(`Falha interna ${secret}`));

    const response = await post({ mark: 'ALPHA', enrichmentLimit: 1 });
    const serialized = await response.text();

    expect(response.status).toBe(500);
    expect(serialized).not.toContain(secret);
    expect(serialized.toLowerCase()).not.toContain('stack');
    expect(JSON.parse(serialized)).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Não foi possível concluir a solicitação.',
      },
    });
  });

  it('não inclui segredo ou estruturas privadas no resultado', async () => {
    const response = await post({ mark: 'ALPHA', enrichmentLimit: 1 });
    const serialized = await response.text();

    for (const forbidden of [
      'OPENAI_API_KEY',
      'server-side-secret',
      'CodPedido',
      'rawHtml',
      'sourceDetail',
      'session',
      'cookie',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('não faz retry quando a aplicação falha', async () => {
    analyze.mockRejectedValue(new Error('Falha controlada.'));

    await post({ mark: 'ALPHA', enrichmentLimit: 1 });

    expect(analyze).toHaveBeenCalledTimes(1);
  });

  it('retorna JSON válido também em rotas inexistentes', async () => {
    const response = await fetch(`${baseUrl}/missing`);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
    });
  });

  it('protege todas as respostas contra cache e sniffing', async () => {
    const response = await fetch(baseUrl);

    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain(
      "default-src 'self'",
    );
  });
});
