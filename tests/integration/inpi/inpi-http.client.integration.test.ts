import { describe, expect, it } from 'vitest';

import { InpiHttpClient } from '../../../src/inpi/http/inpi-http.client.js';

const integrationTestsEnabled =
  process.env.RUN_INPI_INTEGRATION_TESTS === 'true';

describe.skipIf(!integrationTestsEnabled)('InpiHttpClient (INPI real)', () => {
  it('executa uma consulta Radical e abre um único detalhe da pesquisa ativa', async () => {
    const client = new InpiHttpClient();

    const response = await client.searchTrademark({
      mark: 'SECTION',
      mode: 'radical',
    });

    expect(response).toMatchObject({
      query: { mark: 'SECTION', mode: 'radical' },
    });
    expect(response.totalResults).toBeGreaterThan(0);
    expect(response.totalPages).toBeGreaterThan(0);
    expect(response.results).toHaveLength(response.totalResults);

    const processNumbers = response.results.map(
      ({ processNumber }) => processNumber,
    );
    expect(new Set(processNumbers).size).toBe(processNumbers.length);

    const firstResult = response.results[0];
    expect(firstResult).toBeDefined();
    expect(firstResult?.processNumber).toMatch(/^\d{9}$/);
    expect(firstResult?.priority).not.toBe('');
    expect(firstResult?.mark).not.toBe('');
    expect(firstResult?.status).not.toBe('');
    expect(firstResult?.holder).not.toBe('');
    expect(firstResult?.class).not.toBe('');

    const selectedResult =
      response.results.find(
        ({ processNumber }) => processNumber === '816271577',
      ) ?? firstResult;
    expect(selectedResult).toBeDefined();
    if (!selectedResult) {
      throw new Error('A busca real não retornou um processo para abrir o detalhe.');
    }

    const detail = await client.getTrademarkProcess(selectedResult);

    expect(detail.processNumber).toBe(selectedResult.processNumber);
    expect(detail.mark).not.toBe('');
    expect(detail.status).not.toBe('');
    expect(detail.holder).not.toBe('');
    expect(detail.classes.length).toBeGreaterThan(0);
    expect(detail.classes[0]?.code).not.toBe('');
    expect(detail.classes[0]?.specifications.length).toBeGreaterThan(0);
    expect(Array.isArray(detail.petitions)).toBe(true);
    for (const petition of detail.petitions) {
      expect(petition.protocolNumber).toMatch(/^\d+$/);
      expect(petition.date).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      expect(petition.service).not.toBe('');
      expect(petition.client).not.toBe('');
    }
    if (detail.concessionDate !== undefined) {
      expect(detail.concessionDate).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }
    if (detail.validityDate !== undefined) {
      expect(detail.validityDate).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }
    if (detail.representative !== undefined) {
      expect(detail.representative).not.toBe('');
    }
  });
});
