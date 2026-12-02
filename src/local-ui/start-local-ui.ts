import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  createTrademarkAnalysisApplication,
} from '../composition/create-trademark-application.js';
import { TrademarkCompositionError } from '../composition/composition.error.js';
import { loadTrademarkApplicationConfigFromEnv } from '../composition/load-trademark-application-config.js';
import { createLocalUiServer } from './local-ui-server.js';

export const LOCAL_UI_HOST = '127.0.0.1';
export const LOCAL_UI_PORT = 3000;

export const loadLocalUiListenOptions = (
  environment: NodeJS.ProcessEnv = process.env,
) => {
  const host = environment.HOST ?? LOCAL_UI_HOST;
  const portText = environment.PORT ?? String(LOCAL_UI_PORT);
  if (!['127.0.0.1', '0.0.0.0', '::1'].includes(host) ||
      !/^[1-9]\d{0,4}$/u.test(portText) || Number(portText) > 65535) {
    throw new TypeError('HOST ou PORT inválido para a interface local.');
  }
  return { host, port: Number(portText) };
};

export const startLocalUi = async () => {
  const { host, port } = loadLocalUiListenOptions();
  const config = loadTrademarkApplicationConfigFromEnv();
  const application = createTrademarkAnalysisApplication(config);
  const server = createLocalUiServer({ application });

  server.listen(port, host);
  await Promise.race([
    once(server, 'listening'),
    once(server, 'error').then(([error]) => Promise.reject(error)),
  ]);
  const displayHost = host.includes(':') ? `[${host}]` : host;
  console.info(`Interface disponível em http://${displayHost}:${port}`);

  const close = () => server.close();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  return server;
};

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  startLocalUi().catch((error: unknown) => {
    const code =
      error instanceof TrademarkCompositionError
        ? error.code
        : 'LOCAL_UI_START_FAILED';
    console.error(`[local-ui] startup:${code}`);
    process.exitCode = 1;
  });
}
