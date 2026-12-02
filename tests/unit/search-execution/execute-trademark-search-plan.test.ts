import { describe, expect, it, vi } from 'vitest';

import {
  createTrademarkSearchPlan,
  executeTrademarkSearchPlan,
  SearchExecutionError,
  type InpiSearchClient,
  type TrademarkSearchPlan,
  type TrademarkSearchPlanQuery,
  type TrademarkSearchResponse,
  type TrademarkSearchResult,
} from '../../../src/index.js';

const result = (
  processNumber: string,
  overrides: Partial<TrademarkSearchResult> = {},
): TrademarkSearchResult => ({
  processNumber,
  priority: '01/01/2020',
  mark: `MARCA ${processNumber}`,
  status: 'Em exame',
  holder: 'TITULAR EXEMPLO',
  class: '09',
  ...overrides,
});

const response = (
  query: TrademarkSearchPlanQuery,
  results: TrademarkSearchResult[],
): TrademarkSearchResponse => ({
  query: { mark: query.term, mode: query.mode },
  totalResults: results.length,
  totalPages: results.length === 0 ? 0 : 1,
  results,
});

const planWith = (
  ...queries: TrademarkSearchPlanQuery[]
): TrademarkSearchPlan => ({
  originalMark: 'TEST MARK',
  normalizedMark: 'TEST MARK',
  queries,
});

const query = (
  term: string,
  mode: TrademarkSearchPlanQuery['mode'] = 'radical',
  reason: TrademarkSearchPlanQuery['reason'] = 'candidate-core',
): TrademarkSearchPlanQuery => ({ term, mode, reason });

const fakeClient = (
  implementation: InpiSearchClient['searchTrademark'],
) => {
  const searchTrademark = vi.fn(implementation);
  const createClient = vi.fn(() => ({ searchTrademark }));
  return { createClient, searchTrademark };
};

describe('executeTrademarkSearchPlan', () => {
  it('executa um plano com uma query e preserva a perspectiva individual', async () => {
    const plannedQuery = query('ALPHA', 'exact', 'full-mark-exact');
    const found = result('900000001');
    const fake = fakeClient(async () => response(plannedQuery, [found]));

    const execution = await executeTrademarkSearchPlan(
      planWith(plannedQuery),
      { createClient: fake.createClient },
    );

    expect(execution.queries).toEqual([
      {
        query: plannedQuery,
        totalResults: 1,
        totalPages: 1,
        results: [found],
      },
    ]);
    expect(execution.uniqueResults[0]).toEqual({
      ...found,
      origins: [plannedQuery],
    });
  });

  it('executa as três consultas do plano THE HAUS', async () => {
    const plan = createTrademarkSearchPlan('THE HAUS');
    const fake = fakeClient(async (requestedQuery) => {
      const plannedQuery = plan.queries.find(
        ({ term, mode }) =>
          term === requestedQuery.mark && mode === requestedQuery.mode,
      );
      if (!plannedQuery) {
        throw new Error('Consulta inesperada no fake.');
      }
      return response(plannedQuery, []);
    });

    const execution = await executeTrademarkSearchPlan(plan, {
      createClient: fake.createClient,
    });

    expect(execution.queries.map(({ query: item }) => item)).toEqual(
      plan.queries,
    );
    expect(fake.searchTrademark).toHaveBeenCalledTimes(3);
  });

  it('executa sequencialmente na ordem original, usa uma factory e não chama detalhes', async () => {
    const plan = createTrademarkSearchPlan('THE HAUS');
    const callOrder: string[] = [];
    let activeCalls = 0;
    let maximumActiveCalls = 0;
    const getTrademarkProcess = vi.fn();
    const searchTrademark = vi.fn(async (requestedQuery) => {
      activeCalls += 1;
      maximumActiveCalls = Math.max(maximumActiveCalls, activeCalls);
      callOrder.push(`${requestedQuery.mode}:${requestedQuery.mark}`);
      await Promise.resolve();
      activeCalls -= 1;
      const plannedQuery = plan.queries[callOrder.length - 1];
      if (!plannedQuery) {
        throw new Error('Consulta sem item correspondente no plano fake.');
      }
      return response(plannedQuery, []);
    });
    const createClient = vi.fn(() => ({
      searchTrademark,
      getTrademarkProcess,
    }));

    await executeTrademarkSearchPlan(plan, { createClient });

    expect(callOrder).toEqual([
      'exact:THE HAUS',
      'radical:THE HAUS',
      'radical:HAUS',
    ]);
    expect(maximumActiveCalls).toBe(1);
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(getTrademarkProcess).not.toHaveBeenCalled();
  });

  it('mantém um processo encontrado em uma única query', async () => {
    const plannedQuery = query('ALPHA');
    const fake = fakeClient(async () =>
      response(plannedQuery, [result('900000001')]),
    );

    const execution = await executeTrademarkSearchPlan(
      planWith(plannedQuery),
      { createClient: fake.createClient },
    );

    expect(execution.uniqueResults).toHaveLength(1);
    expect(execution.uniqueResults[0]?.origins).toEqual([plannedQuery]);
  });

  it('consolida o mesmo processo em duas queries e acumula origins', async () => {
    const first = query('ALPHA BETA', 'radical', 'full-mark-radical');
    const second = query('ALPHA');
    const shared = result('900000001');
    const responses = [response(first, [shared]), response(second, [shared])];
    const fake = fakeClient(async () => responses.shift()!);

    const execution = await executeTrademarkSearchPlan(
      planWith(first, second),
      { createClient: fake.createClient },
    );

    expect(execution.uniqueResults).toEqual([
      { ...shared, origins: [first, second] },
    ]);
  });

  it('consolida o mesmo processo em três queries', async () => {
    const plan = createTrademarkSearchPlan('THE HAUS');
    const shared = result('900000001');
    let index = 0;
    const fake = fakeClient(async () =>
      response(plan.queries[index++]!, [shared]),
    );

    const execution = await executeTrademarkSearchPlan(plan, {
      createClient: fake.createClient,
    });

    expect(execution.uniqueResults[0]?.origins).toEqual(plan.queries);
  });

  it('não duplica a mesma origin quando a ocorrência se repete na resposta', async () => {
    const plannedQuery = query('ALPHA');
    const shared = result('900000001');
    const fake = fakeClient(async () =>
      response(plannedQuery, [shared, { ...shared }]),
    );

    const execution = await executeTrademarkSearchPlan(
      planWith(plannedQuery),
      { createClient: fake.createClient },
    );

    expect(execution.uniqueResults).toHaveLength(1);
    expect(execution.uniqueResults[0]?.origins).toEqual([plannedQuery]);
  });

  it('usa processNumber como identidade e preserva processos distintos', async () => {
    const plannedQuery = query('ALPHA');
    const samePublicFields = {
      mark: 'ALPHA',
      holder: 'TITULAR',
      status: 'Em exame',
      class: '09',
    };
    const fake = fakeClient(async () =>
      response(plannedQuery, [
        result('900000001', samePublicFields),
        result('900000002', samePublicFields),
      ]),
    );

    const execution = await executeTrademarkSearchPlan(
      planWith(plannedQuery),
      { createClient: fake.createClient },
    );

    expect(
      execution.uniqueResults.map(({ processNumber }) => processNumber),
    ).toEqual(['900000001', '900000002']);
  });

  it('ordena resultados únicos pela primeira ocorrência', async () => {
    const first = query('ALPHA');
    const second = query('BETA');
    const processX = result('900000001');
    const processY = result('900000002');
    const responses = [
      response(first, [processX]),
      response(second, [processY, processX]),
    ];
    const fake = fakeClient(async () => responses.shift()!);

    const execution = await executeTrademarkSearchPlan(
      planWith(first, second),
      { createClient: fake.createClient },
    );

    expect(
      execution.uniqueResults.map(({ processNumber }) => processNumber),
    ).toEqual(['900000001', '900000002']);
  });

  it.each(['priority', 'mark', 'status', 'holder', 'class'] as const)(
    'rejeita dados conflitantes no campo público %s',
    async (field) => {
      const first = query('ALPHA');
      const second = query('BETA');
      const original = result('900000001');
      const conflicting = { ...original, [field]: `${original[field]} alterado` };
      const responses = [
        response(first, [original]),
        response(second, [conflicting]),
      ];
      const fake = fakeClient(async () => responses.shift()!);

      await expect(
        executeTrademarkSearchPlan(planWith(first, second), {
          createClient: fake.createClient,
        }),
      ).rejects.toMatchObject({
        name: 'SearchExecutionError',
        code: 'CONFLICTING_PROCESS_DATA',
      });
    },
  );

  it('falha na primeira query e não executa as seguintes', async () => {
    const first = query('ALPHA');
    const second = query('BETA');
    const fake = fakeClient(async () => {
      throw new Error('falha simulada');
    });

    await expect(
      executeTrademarkSearchPlan(planWith(first, second), {
        createClient: fake.createClient,
      }),
    ).rejects.toMatchObject({ code: 'QUERY_EXECUTION_FAILED' });
    expect(fake.searchTrademark).toHaveBeenCalledTimes(1);
  });

  it('interrompe depois da falha em uma query intermediária', async () => {
    const first = query('ALPHA');
    const second = query('BETA');
    const third = query('GAMMA');
    const fake = fakeClient(async () => {
      if (fake.searchTrademark.mock.calls.length === 2) {
        throw new Error('falha intermediária simulada');
      }
      return response(first, []);
    });

    await expect(
      executeTrademarkSearchPlan(planWith(first, second, third), {
        createClient: fake.createClient,
      }),
    ).rejects.toMatchObject({ code: 'QUERY_EXECUTION_FAILED' });
    expect(fake.searchTrademark).toHaveBeenCalledTimes(2);
  });

  it('rejeita plano vazio antes de criar o cliente', async () => {
    const fake = fakeClient(async () => {
      throw new Error('não deveria executar');
    });

    await expect(
      executeTrademarkSearchPlan(planWith(), {
        createClient: fake.createClient,
      }),
    ).rejects.toMatchObject({ code: 'EMPTY_PLAN' });
    expect(fake.createClient).not.toHaveBeenCalled();
  });

  it('rejeita query inválida antes de criar o cliente', async () => {
    const fake = fakeClient(async () => {
      throw new Error('não deveria executar');
    });

    await expect(
      executeTrademarkSearchPlan(
        planWith(query('  ALPHA  ', 'radical', 'candidate-core')),
        { createClient: fake.createClient },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_QUERY' });
    expect(fake.createClient).not.toHaveBeenCalled();
  });

  it('rejeita resposta com metadados inconsistentes', async () => {
    const plannedQuery = query('ALPHA');
    const fake = fakeClient(async () => ({
      ...response(plannedQuery, [result('900000001')]),
      totalResults: 2,
    }));

    await expect(
      executeTrademarkSearchPlan(planWith(plannedQuery), {
        createClient: fake.createClient,
      }),
    ).rejects.toMatchObject({ code: 'INCONSISTENT_RESPONSE' });
  });

  it('calcula estatísticas sobre ocorrências e processos únicos', async () => {
    const first = query('ALPHA');
    const second = query('BETA');
    const shared = result('900000001');
    const other = result('900000002');
    const responses = [
      response(first, [shared, other]),
      response(second, [shared]),
    ];
    const fake = fakeClient(async () => responses.shift()!);

    const execution = await executeTrademarkSearchPlan(
      planWith(first, second),
      { createClient: fake.createClient },
    );

    expect(execution.statistics).toEqual({
      totalQueries: 2,
      totalOccurrences: 3,
      totalUniqueResults: 2,
    });
  });

  it('encapsula falha da factory em erro próprio', async () => {
    const createClient = vi.fn(() => {
      throw new Error('factory indisponível');
    });

    await expect(
      executeTrademarkSearchPlan(planWith(query('ALPHA')), { createClient }),
    ).rejects.toBeInstanceOf(SearchExecutionError);
    await expect(
      executeTrademarkSearchPlan(planWith(query('ALPHA')), { createClient }),
    ).rejects.toMatchObject({ code: 'CLIENT_CREATION_FAILED' });
  });
});
