import { once } from 'node:events';
import type { Server } from 'node:http';

import { expect, test } from '@playwright/test';

import { TrademarkApplicationError } from '../../src/application/application.error.js';
import type { TrademarkAnalysisApplication } from '../../src/composition/composition.types.js';
import { createLocalUiServer } from '../../src/local-ui/local-ui-server.js';
import { buildLocalUiResult } from '../support/local-ui-fixture.js';

let server: Server;
let baseUrl: string;

const delay = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

test.beforeAll(async () => {
  const application: TrademarkAnalysisApplication = {
    analyze: async (input) => {
      if (input.mark === 'FAIL') {
        throw new TrademarkApplicationError(
          'INVALID_MARK',
          'Falha controlada da aplicação fake.',
        );
      }
      await delay(input.mark === 'SLOW' ? 300 : 15);
      return buildLocalUiResult(input.mark);
    },
  };
  server = createLocalUiServer({
    application,
    logger: { error: () => undefined },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Servidor Playwright sem endereço TCP.');
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  server.close();
  await once(server, 'close');
});

test('abre a página local', async ({ page }) => {
  await page.goto(baseUrl);

  await expect(page).toHaveTitle(/Análise de Marca/);
  await expect(
    page.getByRole('heading', { name: 'Análise preliminar de marca' }),
  ).toBeVisible();
});

test('exibe todos os campos do formulário', async ({ page }) => {
  await page.goto(baseUrl);

  await expect(page.getByLabel('Marca *')).toBeVisible();
  await expect(
    page.getByLabel('Atividade / descrição do negócio'),
  ).toBeVisible();
  await expect(page.getByLabel('Candidatos para aprofundar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analisar marca' })).toBeVisible();
});

test('usa enrichmentLimit 1 por padrão', async ({ page }) => {
  await page.goto(baseUrl);

  await expect(page.getByLabel('Candidatos para aprofundar')).toHaveValue('1');
});

test('valida marca vazia antes do request', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Informe a marca que deseja analisar.',
  );
  await expect(page.locator('#result')).toBeHidden();
});

test('bloqueia o formulário enquanto analisa', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('Marca *').fill('SLOW');
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  await expect(page.getByRole('button', { name: 'Analisando...' })).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Consultando');
  await expect(page.getByRole('heading', { name: 'Visão técnica consolidada' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analisar marca' })).toBeEnabled();
});

test('renderiza resumo e análise preliminar', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('Marca *').fill('ALPHA');
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  await expect(page.getByRole('heading', { name: 'Resumo' })).toBeVisible();
  await expect(page.locator('#summary-grid')).toContainText('Resultados únicos');
  await expect(page.locator('#preliminary-summary')).toContainText(
    'candidato relevante',
  );
});

test('renderiza candidato, dimensões e evidências', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('Marca *').fill('ALPHA');
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  const candidate = page.locator('[data-process-number="900000001"]');
  await expect(candidate).toContainText('ALPHA EDUCAÇÃO');
  await expect(candidate).toContainText('Processo 900000001');
  await expect(candidate).toContainText('Aspecto nominativo');
  await expect(candidate).toContainText('Referências de evidência');
});

test('renderiza warnings e listas técnicas', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('Marca *').fill('ALPHA');
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  await expect(page.locator('#warnings')).toContainText('teste offline');
  await expect(page.locator('#favorable-points')).toContainText('elemento adicional');
  await expect(page.locator('#attention-points')).toContainText('coincidência');
  await expect(page.locator('#limitations')).toContainText('preliminar');
});

test('exibe erro seguro retornado pelo servidor', async ({ page }) => {
  await page.goto(baseUrl);
  await page.getByLabel('Marca *').fill('FAIL');
  await page.getByRole('button', { name: 'Analisar marca' }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Falha controlada da aplicação fake.',
  );
  await expect(page.getByRole('button', { name: 'Analisar marca' })).toBeEnabled();
});

test('mostra disclaimer profissional', async ({ page }) => {
  await page.goto(baseUrl);

  await expect(page.getByLabel('Aviso importante')).toContainText(
    'Não constitui parecer jurídico',
  );
  await expect(page.getByLabel('Aviso importante')).toContainText(
    'nem garante deferimento ou indeferimento',
  );
});

test('não exibe segredo ou configuração server-side', async ({ page }) => {
  await page.goto(baseUrl);
  const body = page.locator('body');

  await expect(body).not.toContainText('OPENAI_API_KEY');
  await expect(body).not.toContainText('server-side-secret');
  await expect(body).not.toContainText('CodPedido');
});
