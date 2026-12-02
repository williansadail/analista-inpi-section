import { describe, expect, it } from 'vitest';

import {
  enrichRankedCandidates,
  InpiHttpClient,
  rankTrademarkResults,
  selectRankedCandidates,
  type ExecutedTrademarkResult,
  type TrademarkResultOrigin,
  type TrademarkSearchQuery,
  type TrademarkSearchResult,
} from '../../../src/index.js';

const integrationTestsEnabled =
  process.env.RUN_INPI_INTEGRATION_TESTS === 'true';

const PROCESS_NUMBER = '923434771';
const ORIGIN: TrademarkResultOrigin = {
  term: 'DUOLINGO',
  mode: 'exact',
  reason: 'full-mark-exact',
};

const controlledResult: ExecutedTrademarkResult = {
  processNumber: PROCESS_NUMBER,
  priority: '',
  mark: 'DUOLINGO',
  status: '',
  holder: '',
  class: '',
  origins: [ORIGIN],
};

describe.skipIf(!integrationTestsEnabled)(
  'Candidate enrichment (INPI real)',
  () => {
    it('relocaliza DUOLINGO em uma nova sessao e abre um unico detalhe', async () => {
      const ranking = rankTrademarkResults({
        targetMark: 'DUOLINGO',
        results: [controlledResult],
      });
      const selected = selectRankedCandidates({ ranking, limit: 1 });

      expect(selected).toHaveLength(1);
      expect(selected[0]?.rank).toBe(1);
      expect(selected[0]?.rankedResult.result.processNumber).toBe(
        PROCESS_NUMBER,
      );

      let clientCreations = 0;
      let searchCalls = 0;
      let detailCalls = 0;
      const observedQueries: TrademarkSearchQuery[] = [];
      const detailInputs: TrademarkSearchResult[] = [];

      const enriched = await enrichRankedCandidates({
        candidates: selected,
        createClient: () => {
          clientCreations += 1;
          const client = new InpiHttpClient();
          return {
            searchTrademark: async (query) => {
              searchCalls += 1;
              observedQueries.push(query);
              return client.searchTrademark(query);
            },
            getTrademarkProcess: async (result) => {
              detailCalls += 1;
              detailInputs.push(result);
              return client.getTrademarkProcess(result);
            },
          };
        },
      });

      expect(clientCreations).toBe(1);
      expect(searchCalls).toBe(1);
      expect(detailCalls).toBe(1);
      expect(observedQueries).toEqual([{ mark: 'DUOLINGO', mode: 'exact' }]);
      expect(detailInputs).toHaveLength(1);
      expect(detailInputs[0]?.processNumber).toBe(PROCESS_NUMBER);

      expect(enriched).toHaveLength(1);
      const candidate = enriched[0];
      expect(candidate).toBeDefined();
      if (!candidate) {
        throw new Error('O enriquecimento real nao retornou o candidato esperado.');
      }

      expect(candidate.rank).toBe(1);
      expect(candidate.detail.processNumber).toBe(PROCESS_NUMBER);
      expect(candidate.matchedOrigin).toEqual(ORIGIN);
      expect(candidate.rankedResult).toBe(ranking.results[0]);
      expect(candidate.rankedResult.score).toBe(100);
      expect(candidate.rankedResult.result.origins).toBe(
        controlledResult.origins,
      );

      expect(candidate.detail.mark).not.toBe('');
      expect(candidate.detail.presentation).not.toBe('');
      expect(candidate.detail.nature).not.toBe('');
      expect(candidate.detail.filingDate).not.toBe('');
      expect(candidate.detail.classes.length).toBeGreaterThan(0);
      expect(Array.isArray(candidate.detail.publications)).toBe(true);
      expect(Array.isArray(candidate.detail.petitions)).toBe(true);
    });
  },
);
