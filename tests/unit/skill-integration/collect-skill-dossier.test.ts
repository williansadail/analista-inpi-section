import { describe, expect, it, vi } from 'vitest';

import type { CandidateEnrichmentClient } from '../../../src/candidate-enrichment/candidate-enrichment.types.js';
import type { TrademarkProcessDetail } from '../../../src/inpi/types/trademark-process.types.js';
import type { TrademarkSearchResult } from '../../../src/inpi/types/trademark-search.types.js';
import { collectSkillDossier, snapshotSha256 } from '../../../src/skill-integration/collect-skill-dossier.js';
import { createOfflineFixtureClientFactory } from '../../../src/skill-integration/offline-fixture-client.js';

const engine = { packageVersion: 'test', sourceSnapshotSha256: 'fixture-source-hash' };
const result = (): TrademarkSearchResult => ({
  processNumber: '900000001', priority: '01/01/2024', mark: 'ALPHA',
  status: 'Pedido em análise', holder: 'EXEMPLO', class: 'NCL(12) 41',
});
const detail = (): TrademarkProcessDetail => ({
  processNumber: '900000001', mark: 'ALPHA', status: 'Pedido em análise',
  presentation: 'Nominativa', nature: 'Serviço', holder: 'EXEMPLO',
  filingDate: '01/01/2024', classes: [{ code: '41', system: 'nice', specifications: ['Educação'] }],
  publications: [], petitions: [],
});

const factory = (options: { empty?: boolean; wrongDetail?: boolean; changed?: boolean; missing?: boolean } = {}) => {
  let count = 0;
  return vi.fn((): CandidateEnrichmentClient => {
    const enrichment = count++ > 0;
    let original: TrademarkSearchResult;
    return {
      async searchTrademark(query) {
        original = result();
        if (enrichment && options.changed) original.holder = 'OUTRO TITULAR';
        return {
          query, totalResults: options.empty || options.missing ? 0 : 1,
          totalPages: 1, results: options.empty || options.missing ? [] : [original],
        };
      },
      async getTrademarkProcess(received) {
        expect(received).toBe(original);
        return { ...detail(), ...(options.wrongDetail ? { processNumber: '900000002' } : {}),
          cookie: 'DO-NOT-SERIALIZE', CodPedido: 'PRIVATE-ID' } as TrademarkProcessDetail;
      },
    };
  });
};

describe('BuscaWeb → skill dossier', () => {
  it('replays the real HTTP client, pagination and detail parsers with historical fixtures', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network'));
    try {
      const dossier = await collectSkillDossier({ mark: 'SECTION', enrichmentLimit: 1 }, {
        createClient: await createOfflineFixtureClientFactory(), source: 'offline-fixture', engine,
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(dossier.evidence.statistics).toMatchObject({ uniqueProcesses: 27, detailedProcesses: 1, undetailedProcesses: 26 });
      expect(dossier.collection.searches.map((item) => [item.purpose, item.snapshot.totalPages])).toEqual([
        ['plan', 1], ['plan', 2], ['relocation', 1],
      ]);
      const capturedDetail = dossier.collection.details[0]!;
      const relocation = dossier.collection.searches.find((item) => item.id === capturedDetail.searchId)!;
      expect(relocation.purpose).toBe('relocation');
      expect(relocation.clientId).toBe(capturedDetail.clientId);
      expect(relocation.snapshot.results.some((item) => item.processNumber === capturedDetail.snapshot.processNumber)).toBe(true);
      expect(dossier.collection.links.find((item) => item.processNumber === capturedDetail.snapshot.processNumber)).toMatchObject({
        detailId: capturedDetail.id, detailSearchId: relocation.id,
      });
      expect(dossier.collection.links.every((item) => item.searchIds.length > 0)).toBe(true);
      for (const capture of [...dossier.collection.searches, ...dossier.collection.details]) {
        expect(capture.sha256).toBe(snapshotSha256(capture.snapshot));
      }
      expect(dossier.coverage.preventiveStages).toHaveLength(14);
      expect(dossier.review.recommendation).toBeNull();
      expect(dossier.run).toMatchObject({ source: 'offline-fixture', rawHtmlCaptured: false });
      expect(JSON.stringify(dossier)).not.toContain('JSESSIONID');
      expect(JSON.stringify(dossier)).not.toContain('CodPedido');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('records independent run/search identifiers and true operation times', async () => {
    let time = 0;
    const now = () => new Date(Date.UTC(2026, 10, 5, 12, 0, time++)).toISOString();
    const first = await collectSkillDossier({ mark: 'ALPHA', businessDescription: ' Educação ' }, {
      createClient: factory(), source: 'live-inpi', engine, now,
    });
    const second = await collectSkillDossier({ mark: 'ALPHA' }, { createClient: factory(), source: 'live-inpi', engine });
    expect(first.run.id).not.toBe(second.run.id);
    expect(first.collection.searches[0]?.id).not.toBe(second.collection.searches[0]?.id);
    expect(first.collection.searches[0]!.startedAt < first.collection.searches[0]!.completedAt).toBe(true);
    expect(first.subject.businessDescription).toBe('Educação');
    expect(JSON.stringify(first)).not.toContain('DO-NOT-SERIALIZE');
    expect(JSON.stringify(first)).not.toContain('PRIVATE-ID');
  });

  it('does not treat zero results as a favorable conclusion or complete preventive work', async () => {
    const createClient = factory({ empty: true });
    const dossier = await collectSkillDossier({ mark: 'ALPHA' }, { createClient, source: 'live-inpi', engine });
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(dossier.collection.details).toEqual([]);
    expect(dossier.review).toMatchObject({ status: 'pending-skill-review', recommendation: null, risks: [] });
    expect(dossier.coverage.preventiveStages.every((item) => item.status !== 'approved')).toBe(true);
  });

  it('rejects a mismatched official detail before emitting a dossier', async () => {
    await expect(collectSkillDossier({ mark: 'ALPHA' }, {
      createClient: factory({ wrongDetail: true }), source: 'live-inpi', engine,
    })).rejects.toMatchObject({ code: 'DETAIL_FAILED', cause: { code: 'DETAIL_MISMATCH' } });
  });

  it('rejects changed public data between initial search and relocation', async () => {
    await expect(collectSkillDossier({ mark: 'ALPHA' }, {
      createClient: factory({ changed: true }), source: 'live-inpi', engine,
    })).rejects.toMatchObject({ code: 'RESULT_CHANGED' });
  });

  it('rejects client reuse across plan and enrichment', async () => {
    const client = factory()();
    await expect(collectSkillDossier({ mark: 'ALPHA' }, {
      createClient: () => client, source: 'live-inpi', engine,
    })).rejects.toMatchObject({ code: 'CLIENT_CREATION_FAILED', cause: { code: 'CLIENT_REUSED' } });
  });

  it('rejects incomplete pagination before producing evidence', async () => {
    const createClient = factory();
    const original = createClient();
    await expect(collectSkillDossier({ mark: 'ALPHA' }, {
      createClient: () => ({ ...original, searchTrademark: async (query) => ({
        query, totalResults: 2, totalPages: 2, results: [result()],
      }) }), source: 'live-inpi', engine,
    })).rejects.toMatchObject({ code: 'QUERY_EXECUTION_FAILED', cause: { code: 'INCONSISTENT_SEARCH' } });
  });
});
