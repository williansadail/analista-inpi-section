import { describe, expect, it } from 'vitest';

import {
  analyzeTrademark,
  InpiHttpClient,
  type CandidateEnrichmentClient,
  type InpiSearchClient,
  type TrademarkResultOrigin,
  type TrademarkSearchQuery,
  type TrademarkSearchResult,
  type TrademarkSimilarityMetrics,
} from '../../../src/index.js';

const integrationTestsEnabled =
  process.env.RUN_INPI_INTEGRATION_TESTS === 'true';

const expectedPlan = [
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
] as const;

const originIdentity = (origin: TrademarkResultOrigin) =>
  JSON.stringify([origin.term, origin.mode, origin.reason]);

const expectMetricsWithinContract = (metrics: TrademarkSimilarityMetrics) => {
  expect(typeof metrics.exactMatch).toBe('boolean');
  expect(typeof metrics.normalizedExactMatch).toBe('boolean');
  for (const value of [
    metrics.containment,
    metrics.editSimilarity,
    metrics.jaroWinkler,
    metrics.tokenSimilarity,
  ]) {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  }
};

describe.skipIf(!integrationTestsEnabled)(
  'Trademark analysis orchestrator (INPI real)',
  () => {
    it('executa o pipeline DUOLINGO completo com enrichmentLimit 1', async () => {
      let executionClientCreations = 0;
      let enrichmentClientCreations = 0;
      let planSearches = 0;
      let relocationSearches = 0;
      let detailOperations = 0;

      const createSearchClient = (): InpiSearchClient => {
        executionClientCreations += 1;
        const client = new InpiHttpClient();
        return {
          searchTrademark: async (query: TrademarkSearchQuery) => {
            planSearches += 1;
            return client.searchTrademark(query);
          },
        };
      };
      const createEnrichmentClient = (): CandidateEnrichmentClient => {
        enrichmentClientCreations += 1;
        const client = new InpiHttpClient();
        return {
          searchTrademark: async (query: TrademarkSearchQuery) => {
            relocationSearches += 1;
            return client.searchTrademark(query);
          },
          getTrademarkProcess: async (result: TrademarkSearchResult) => {
            detailOperations += 1;
            return client.getTrademarkProcess(result);
          },
        };
      };

      const analysis = await analyzeTrademark(
        { mark: 'DUOLINGO', enrichmentLimit: 1 },
        { createSearchClient, createEnrichmentClient },
      );

      expect(analysis.input).toEqual({
        mark: 'DUOLINGO',
        enrichmentLimit: 1,
      });
      expect(analysis.plan.queries).toEqual(expectedPlan);
      expect(analysis.execution.statistics.totalQueries).toBe(2);
      expect(analysis.execution.queries).toHaveLength(2);
      expect(analysis.execution.statistics.totalOccurrences).toBeGreaterThanOrEqual(
        analysis.execution.statistics.totalUniqueResults,
      );
      expect(analysis.execution.uniqueResults).toHaveLength(
        analysis.execution.statistics.totalUniqueResults,
      );

      expect(analysis.ranking.results.length).toBeGreaterThan(0);
      expect(analysis.selectedCandidates).toHaveLength(1);
      expect(analysis.enrichedCandidates).toHaveLength(1);

      const selected = analysis.selectedCandidates[0];
      const enriched = analysis.enrichedCandidates[0];
      expect(selected).toBeDefined();
      expect(enriched).toBeDefined();
      if (!selected || !enriched) {
        throw new Error('A análise real não retornou o candidato top 1.');
      }

      expect(selected.rank).toBe(1);
      expect(enriched.rank).toBe(1);
      expect(selected.rankedResult.score).toBeGreaterThanOrEqual(0);
      expect(selected.rankedResult.score).toBeLessThanOrEqual(100);
      expectMetricsWithinContract(selected.rankedResult.metrics);
      expect(
        selected.rankedResult.metrics.exactMatch ||
          selected.rankedResult.metrics.normalizedExactMatch,
      ).toBe(true);
      expect(enriched.rankedResult).toBe(selected.rankedResult);
      expect(enriched.detail.processNumber).not.toBe('');
      expect(enriched.detail.processNumber).toBe(
        selected.rankedResult.result.processNumber,
      );
      expect(enriched.matchedOrigin).toEqual(
        expect.objectContaining({ term: 'DUOLINGO' }),
      );
      expect(selected.rankedResult.result.origins).toContainEqual(
        enriched.matchedOrigin,
      );
      expect(enriched.detail.classes.length).toBeGreaterThan(0);
      expect(Array.isArray(enriched.detail.publications)).toBe(true);
      expect(Array.isArray(enriched.detail.petitions)).toBe(true);

      expect(analysis.statistics).toEqual({
        plannedQueries: analysis.plan.queries.length,
        totalOccurrences: analysis.execution.statistics.totalOccurrences,
        uniqueResults: analysis.execution.uniqueResults.length,
        rankedResults: analysis.ranking.results.length,
        selectedCandidates: 1,
        enrichedCandidates: 1,
      });

      const distinctSelectedOrigins = new Set(
        selected.rankedResult.result.origins.map(originIdentity),
      ).size;
      expect(analysis.logicalBudget).toEqual({
        estimatedEnrichmentCandidates: 1,
        estimatedMaximumRelocationSearches: distinctSelectedOrigins,
        estimatedDetailRequests: 1,
      });
      expect(distinctSelectedOrigins).toBeGreaterThanOrEqual(1);

      expect(executionClientCreations).toBe(1);
      expect(enrichmentClientCreations).toBe(1);
      expect(planSearches).toBe(2);
      expect(relocationSearches).toBeGreaterThanOrEqual(1);
      expect(relocationSearches).toBeLessThanOrEqual(
        distinctSelectedOrigins,
      );
      expect(detailOperations).toBe(1);

      console.info(
        'DUOLINGO trademark analysis summary',
        JSON.stringify({
          input: analysis.input,
          plan: analysis.plan.queries,
          execution: analysis.execution.statistics,
          rankedResults: analysis.ranking.results.length,
          topCandidate: {
            mark: selected.rankedResult.result.mark,
            processNumber: selected.rankedResult.result.processNumber,
            score: selected.rankedResult.score,
            origins: selected.rankedResult.result.origins,
          },
          enrichedProcessNumber: enriched.detail.processNumber,
          matchedOrigin: enriched.matchedOrigin,
          statistics: analysis.statistics,
          logicalBudget: analysis.logicalBudget,
          logicalOperations: {
            planSearches,
            relocationSearches,
            detailOperations,
          },
        }),
      );
    });
  },
);
