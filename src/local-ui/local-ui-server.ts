import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { TrademarkApplicationError } from '../application/application.error.js';
import { AnalysisOutputValidationError } from '../analysis-output/analysis-output.error.js';
import { AnalysisProviderError } from '../analysis-provider/analysis-provider.error.js';
import { OpenAIAnalysisProviderError } from '../analysis-provider/openai/openai-analysis-provider.error.js';
import { AnalysisTransportError } from '../analysis-transport/analysis-transport.error.js';
import { InpiHttpError } from '../inpi/errors/inpi-http.error.js';
import type { AnalyzeTrademarkApplicationInput } from '../application/application.types.js';
import type {
  CreateLocalUiServerOptions,
  LocalUiLogEvent,
  LocalUiLogger,
} from './local-ui.types.js';

const MAX_REQUEST_BODY_BYTES = 32 * 1024;

const defaultLogger: LocalUiLogger = {
  error: ({ category, code }) => {
    console.error(`[local-ui] ${category}:${code}`);
  },
};

class LocalUiRequestError extends Error {
  public constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LocalUiRequestError';
  }
}

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
} as const;

const writeResponse = (
  response: ServerResponse,
  status: number,
  contentType: string,
  body: string,
) => {
  response.writeHead(status, {
    ...securityHeaders,
    'Content-Type': contentType,
  });
  response.end(body);
};

const writeJson = (
  response: ServerResponse,
  status: number,
  payload: unknown,
) => {
  writeResponse(
    response,
    status,
    'application/json; charset=utf-8',
    JSON.stringify(payload),
  );
};

const readJsonBody = async (request: IncomingMessage): Promise<unknown> => {
  const contentType = request.headers['content-type']?.toLowerCase();
  if (!contentType?.startsWith('application/json')) {
    throw new LocalUiRequestError(
      415,
      'INVALID_CONTENT_TYPE',
      'Envie o corpo como application/json.',
    );
  }

  const chunks: Buffer[] = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_REQUEST_BODY_BYTES) {
      tooLarge = true;
      continue;
    }
    chunks.push(buffer);
  }
  if (tooLarge) {
    throw new LocalUiRequestError(
      413,
      'PAYLOAD_TOO_LARGE',
      'O corpo da requisição excede o limite permitido.',
    );
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new LocalUiRequestError(
      400,
      'INVALID_JSON',
      'O corpo da requisição não contém JSON válido.',
    );
  }
};

const isExternalError = (error: unknown) =>
  error instanceof InpiHttpError ||
  error instanceof AnalysisProviderError ||
  error instanceof OpenAIAnalysisProviderError ||
  error instanceof AnalysisTransportError ||
  error instanceof AnalysisOutputValidationError;

const logSafely = (logger: LocalUiLogger, event: LocalUiLogEvent) => {
  try {
    logger.error(event);
  } catch {
    // Logging must never alter the HTTP response or expose the original error.
  }
};

const handleError = (
  error: unknown,
  response: ServerResponse,
  logger: LocalUiLogger,
) => {
  if (error instanceof LocalUiRequestError) {
    logSafely(logger, { category: 'input', code: error.code });
    writeJson(response, error.status, {
      error: { code: error.code, message: error.message },
    });
    return;
  }
  if (error instanceof TrademarkApplicationError) {
    logSafely(logger, { category: 'input', code: error.code });
    writeJson(response, 400, {
      error: { code: error.code, message: error.message },
    });
    return;
  }
  if (isExternalError(error)) {
    logSafely(logger, { category: 'external', code: 'DEPENDENCY_FAILURE' });
    writeJson(response, 502, {
      error: {
        code: 'EXTERNAL_SERVICE_ERROR',
        message:
          'Não foi possível concluir a análise devido a uma dependência externa.',
      },
    });
    return;
  }

  logSafely(logger, { category: 'internal', code: 'UNEXPECTED_ERROR' });
  writeJson(response, 500, {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Não foi possível concluir a solicitação.',
    },
  });
};

const staticFiles = {
  '/': { name: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': {
    name: 'app.js',
    contentType: 'text/javascript; charset=utf-8',
  },
  '/styles.css': { name: 'styles.css', contentType: 'text/css; charset=utf-8' },
} as const;

export const createLocalUiServer = ({
  application,
  assetsDirectory = resolve(process.cwd(), 'public', 'local-ui'),
  logger = defaultLogger,
}: CreateLocalUiServerOptions) => {
  if (!application || typeof application.analyze !== 'function') {
    throw new TypeError('Uma aplicação com analyze() é obrigatória.');
  }

  return createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    try {
      if (request.method === 'GET' && url.pathname === '/healthz') {
        writeJson(response, 200, { status: 'ok' });
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/analyze') {
        const input = (await readJsonBody(
          request,
        )) as AnalyzeTrademarkApplicationInput;
        const result = await application.analyze(input);
        writeJson(response, 200, result);
        return;
      }

      if (request.method === 'GET' && url.pathname === '/api/analyze') {
        writeJson(response, 405, {
          error: {
            code: 'METHOD_NOT_ALLOWED',
            message: 'Use POST para executar uma análise.',
          },
        });
        return;
      }

      if (request.method === 'GET' && Object.hasOwn(staticFiles, url.pathname)) {
        const asset = staticFiles[url.pathname as keyof typeof staticFiles];
        const body = await readFile(resolve(assetsDirectory, asset.name), 'utf8');
        writeResponse(response, 200, asset.contentType, body);
        return;
      }

      writeJson(response, 404, {
        error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
      });
    } catch (error: unknown) {
      handleError(error, response, logger);
    }
  });
};
