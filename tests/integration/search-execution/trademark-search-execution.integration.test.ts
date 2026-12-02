import { describe, expect, it } from 'vitest';

import {
  createTrademarkSearchPlan,
  executeTrademarkSearchPlan,
  InpiHttpClient,
} from '../../../src/index.js';

const integrationTestsEnabled =
  process.env.RUN_INPI_INTEGRATION_TESTS === 'true';

const queryIdentity = (query: {
  term: string;
  mode: 'exact' | 'radical';
  reason: string;
}) => `${query.mode}\u0000${query.term}\u0000${query.reason}`;

describe.skipIf(!integrationTestsEnabled)(
  'Trademark search execution (INPI real)',
  () => {
    it('executa sequencialmente o plano DUOLINGO e consolida sua proveniência', async () => {
      const plan = createTrademarkSearchPlan('DUOLINGO');
      expect(plan.queries).toEqual([
        {
          term: 'DUOLINGO',
          mode: 'exact',
          reason: 'full-mark-exact',
        },
        {
          term: 'DUOLINGO',
          mode: 'radical',
          reason: 'full-mark-radical',
        },
      ]);

      const execution = await executeTrademarkSearchPlan(plan, {
        createClient: () => new InpiHttpClient(),
      });

      expect(execution.statistics.totalQueries).toBe(2);
      expect(execution.queries).toHaveLength(2);
      expect(execution.queries.map(({ query }) => query)).toEqual(plan.queries);
      expect(execution.statistics.totalOccurrences).toBeGreaterThanOrEqual(
        execution.statistics.totalUniqueResults,
      );
      expect(execution.uniqueResults).toHaveLength(
        execution.statistics.totalUniqueResults,
      );

      const processNumbers = execution.uniqueResults.map(
        ({ processNumber }) => processNumber,
      );
      expect(processNumbers.every(Boolean)).toBe(true);
      expect(new Set(processNumbers).size).toBe(processNumbers.length);

      const planOrigins = new Set(plan.queries.map(queryIdentity));
      for (const uniqueResult of execution.uniqueResults) {
        expect(uniqueResult.origins.length).toBeGreaterThan(0);
        const originIdentities = uniqueResult.origins.map(queryIdentity);
        expect(
          originIdentities.every((identity) => planOrigins.has(identity)),
        ).toBe(true);
        expect(new Set(originIdentities).size).toBe(originIdentities.length);
      }

      const processesFoundByBothQueries = execution.uniqueResults.filter(
        ({ origins }) =>
          new Set(origins.map(({ mode }) => mode)).size === 2,
      );
      for (const uniqueResult of processesFoundByBothQueries) {
        expect(uniqueResult.origins).toHaveLength(2);
      }

      console.info(
        'DUOLINGO execution summary',
        JSON.stringify({
          plan: plan.queries,
          totalQueries: execution.statistics.totalQueries,
          totalOccurrences: execution.statistics.totalOccurrences,
          totalUniqueResults: execution.statistics.totalUniqueResults,
          processesFoundByBothQueries:
            processesFoundByBothQueries.length,
        }),
      );
    });
  },
);
