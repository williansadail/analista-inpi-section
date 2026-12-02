import { describe, expect, it } from 'vitest';

import {
  analyzeTrademark,
  InpiHttpClient,
  interpretTrademarkAnalysis,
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
  'Technical interpretation (INPI real)',
  () => {
    it('interpreta a análise real de DUOLINGO com enrichmentLimit 1', async () => {
      let planSearches = 0;
      let relocationSearches = 0;
      let detailOperations = 0;

      const createSearchClient = (): InpiSearchClient => {
        const client = new InpiHttpClient();
        return {
          searchTrademark: async (query: TrademarkSearchQuery) => {
            planSearches += 1;
            return client.searchTrademark(query);
          },
        };
      };
      const createEnrichmentClient = (): CandidateEnrichmentClient => {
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
      const interpretation = interpretTrademarkAnalysis(analysis);

      expect(analysis.plan.queries).toEqual(expectedPlan);
      expect(analysis.selectedCandidates).toHaveLength(1);
      expect(analysis.enrichedCandidates).toHaveLength(1);
      expect(interpretation.candidateSummaries).toHaveLength(1);

      const selected = analysis.selectedCandidates[0];
      const enriched = analysis.enrichedCandidates[0];
      const summary = interpretation.candidateSummaries[0];
      expect(selected).toBeDefined();
      expect(enriched).toBeDefined();
      expect(summary).toBeDefined();
      if (!selected || !enriched || !summary) {
        throw new Error('O fluxo real não retornou o candidato top 1.');
      }

      const processNumber = selected.rankedResult.result.processNumber;
      expect(processNumber).not.toBe('');
      expect(enriched.detail.processNumber).toBe(processNumber);
      expect(summary.rank).toBe(1);
      expect(summary.rank).toBe(enriched.rank);
      expect(summary.facts.processNumber).toBe(processNumber);
      expect(summary.facts.mark).toBe(enriched.detail.mark);
      expect(summary.facts.statusRaw).toBe(enriched.detail.status);
      expect(summary.facts.holder).toBe(enriched.detail.holder);
      expect(summary.sourceDetail).toBe(enriched.detail);

      const similarity = summary.nominativeSimilarity;
      expect(similarity.similarityScore).toBe(selected.rankedResult.score);
      expect(similarity.similarityScore).toBeGreaterThanOrEqual(0);
      expect(similarity.similarityScore).toBeLessThanOrEqual(100);
      expect(similarity.similarityMetrics).toBe(
        selected.rankedResult.metrics,
      );
      expectMetricsWithinContract(similarity.similarityMetrics);

      const origins = selected.rankedResult.result.origins;
      expect(origins.length).toBeGreaterThan(0);
      expect(summary.provenance.origins).toEqual(origins);
      expect(origins.map(originIdentity)).toContain(
        originIdentity(enriched.matchedOrigin),
      );
      expect(summary.provenance.appearedInExactSearch).toBe(
        origins.some(({ mode }) => mode === 'exact'),
      );
      expect(summary.provenance.appearedInRadicalSearch).toBe(
        origins.some(({ mode }) => mode === 'radical'),
      );
      expect(summary.provenance.appearedInCandidateCoreSearch).toBe(
        origins.some(({ reason }) => reason === 'candidate-core'),
      );

      expect(summary.facts.classes.length).toBeGreaterThan(0);
      expect(summary.facts.classes).toEqual(enriched.detail.classes);
      for (const item of summary.facts.classes) {
        expect(item.code).not.toBe('');
        expect(['national', 'nice']).toContain(item.system);
        expect(Array.isArray(item.specifications)).toBe(true);
      }
      expect(summary.facts.publications).toEqual(
        enriched.detail.publications,
      );
      expect(summary.facts.petitions).toEqual(enriched.detail.petitions);
      expect(summary.derivedSignals.classCount).toBe(
        summary.facts.classes.length,
      );
      expect(summary.derivedSignals.publicationsCount).toBe(
        summary.facts.publications.length,
      );
      expect(summary.derivedSignals.petitionsCount).toBe(
        summary.facts.petitions.length,
      );

      const metrics = similarity.similarityMetrics;
      expect(interpretation.technicalStatistics).toEqual({
        candidateCount: 1,
        exactMatchCount: Number(metrics.exactMatch),
        normalizedExactMatchCount: Number(metrics.normalizedExactMatch),
        averageSimilarityScore: similarity.similarityScore,
        highestSimilarityScore: similarity.similarityScore,
        totalClassCount: summary.facts.classes.length,
        candidatesWithMultipleClasses: Number(
          summary.facts.classes.length > 1,
        ),
      });

      expect(planSearches).toBe(2);
      expect(relocationSearches).toBeGreaterThanOrEqual(1);
      expect(relocationSearches).toBeLessThanOrEqual(origins.length);
      expect(detailOperations).toBe(1);

      console.log(
        'DUOLINGO technical interpretation summary',
        JSON.stringify({
          input: analysis.input,
          plan: analysis.plan.queries,
          selectedCandidates: analysis.selectedCandidates.length,
          enrichedCandidates: analysis.enrichedCandidates.length,
          candidateSummaries: interpretation.candidateSummaries.length,
          processNumber,
          interpretedProcessNumber: summary.facts.processNumber,
          similarityScore: similarity.similarityScore,
          exactMatch: metrics.exactMatch,
          normalizedExactMatch: metrics.normalizedExactMatch,
          provenance: summary.provenance,
          classCount: summary.derivedSignals.classCount,
          publicationsCount: summary.derivedSignals.publicationsCount,
          petitionsCount: summary.derivedSignals.petitionsCount,
          technicalStatistics: interpretation.technicalStatistics,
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
