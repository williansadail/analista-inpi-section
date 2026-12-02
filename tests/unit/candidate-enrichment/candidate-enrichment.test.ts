import { describe, expect, it, vi } from 'vitest';

import {
  enrichRankedCandidates,
  selectRankedCandidates,
  type CandidateEnrichmentClient,
  type ExecutedTrademarkResult,
  type RankedTrademarkResult,
  type SelectedTrademarkCandidate,
  type TrademarkProcessDetail,
  type TrademarkRanking,
  type TrademarkResultOrigin,
  type TrademarkSearchQuery,
  type TrademarkSearchResponse,
  type TrademarkSearchResult,
} from '../../../src/index.js';

const origin = (
  term: string,
  mode: TrademarkResultOrigin['mode'] = 'radical',
  reason: TrademarkResultOrigin['reason'] = 'candidate-core',
): TrademarkResultOrigin => ({ term, mode, reason });

const searchResult = (
  processNumber: string,
  mark = 'ALPHA',
): TrademarkSearchResult => ({
  processNumber,
  priority: '01/01/2020',
  mark,
  status: 'Em exame',
  holder: 'TITULAR EXEMPLO',
  class: '09',
});

const rankedResult = (
  processNumber: string,
  origins: TrademarkResultOrigin[] = [origin('ALPHA')],
  mark = 'ALPHA',
  score = 80,
): RankedTrademarkResult => {
  const result: ExecutedTrademarkResult = {
    ...searchResult(processNumber, mark),
    origins,
  };
  return {
    result,
    score,
    metrics: {
      exactMatch: false,
      normalizedExactMatch: false,
      containment: 0.5,
      editSimilarity: 0.8,
      jaroWinkler: 0.9,
      tokenSimilarity: 0.5,
    },
  };
};

const ranking = (
  results: RankedTrademarkResult[],
): TrademarkRanking => ({
  targetMark: 'ALPHA',
  normalizedTargetMark: 'ALPHA',
  results,
});

const selectedCandidate = (
  processNumber: string,
  origins: TrademarkResultOrigin[] = [origin('ALPHA')],
  rank = 1,
  mark = 'ALPHA',
): SelectedTrademarkCandidate => ({
  rank,
  rankedResult: rankedResult(processNumber, origins, mark),
});

const processDetail = (
  processNumber: string,
  mark = 'ALPHA',
): TrademarkProcessDetail => ({
  processNumber,
  mark,
  status: 'Em exame',
  presentation: 'Nominativa',
  nature: 'Produto e/ou serviço',
  holder: 'TITULAR EXEMPLO',
  filingDate: '01/01/2020',
  classes: [],
  petitions: [],
  publications: [],
});

const searchResponse = (
  query: TrademarkSearchQuery,
  results: TrademarkSearchResult[],
): TrademarkSearchResponse => ({
  query,
  totalResults: results.length,
  totalPages: 1,
  results,
});

const fakeClientFor = (
  processNumber: string,
  events?: string[],
): CandidateEnrichmentClient & {
  searchTrademark: ReturnType<typeof vi.fn>;
  getTrademarkProcess: ReturnType<typeof vi.fn>;
} => {
  const relocated = searchResult(processNumber);
  return {
    searchTrademark: vi.fn(async (query: TrademarkSearchQuery) => {
      events?.push(`search:${processNumber}`);
      await Promise.resolve();
      return searchResponse(query, [relocated]);
    }),
    getTrademarkProcess: vi.fn(async (result: TrademarkSearchResult) => {
      events?.push(`detail:${processNumber}`);
      await Promise.resolve();
      return processDetail(result.processNumber, result.mark);
    }),
  };
};

describe('selectRankedCandidates', () => {
  const results = [
    rankedResult('900000001', undefined, 'ALPHA', 100),
    rankedResult('900000002', undefined, 'ALPHA TECH', 80),
    rankedResult('900000003', undefined, 'BETA', 30),
  ];

  it('seleciona o primeiro resultado para top 1', () => {
    expect(selectRankedCandidates({ ranking: ranking(results), limit: 1 })).toEqual([
      { rank: 1, rankedResult: results[0] },
    ]);
  });

  it('seleciona os primeiros N resultados', () => {
    expect(selectRankedCandidates({ ranking: ranking(results), limit: 2 })).toEqual([
      { rank: 1, rankedResult: results[0] },
      { rank: 2, rankedResult: results[1] },
    ]);
  });

  it('retorna toda a lista quando ela é menor que o limite', () => {
    expect(selectRankedCandidates({ ranking: ranking(results), limit: 10 })).toHaveLength(3);
  });

  it('retorna lista vazia para ranking vazio', () => {
    expect(selectRankedCandidates({ ranking: ranking([]), limit: 5 })).toEqual([]);
  });

  it('rejeita limite zero', () => {
    expect(() =>
      selectRankedCandidates({ ranking: ranking(results), limit: 0 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SELECTION_LIMIT' }));
  });

  it('rejeita limite negativo', () => {
    expect(() =>
      selectRankedCandidates({ ranking: ranking(results), limit: -1 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SELECTION_LIMIT' }));
  });

  it('rejeita limite não inteiro', () => {
    expect(() =>
      selectRankedCandidates({ ranking: ranking(results), limit: 1.5 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SELECTION_LIMIT' }));
  });

  it('preserva a ordem e as referências do ranking', () => {
    const selected = selectRankedCandidates({ ranking: ranking(results), limit: 3 });

    expect(selected.map(({ rankedResult: item }) => item)).toEqual(results);
    expect(selected[0]?.rankedResult).toBe(results[0]);
    expect(selected[1]?.rankedResult).toBe(results[1]);
    expect(selected[2]?.rankedResult).toBe(results[2]);
  });

  it('rejeita ranking sem lista de resultados', () => {
    expect(() =>
      selectRankedCandidates({
        ranking: {} as TrademarkRanking,
        limit: 1,
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_RANKING' }));
  });
});

describe('enrichRankedCandidates', () => {
  it('retorna vazio sem criar cliente quando não há candidatos', async () => {
    const createClient = vi.fn(() => fakeClientFor('900000001'));

    await expect(
      enrichRankedCandidates({ candidates: [], createClient }),
    ).resolves.toEqual([]);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejeita candidatos que não formam uma lista', async () => {
    await expect(
      enrichRankedCandidates({
        candidates: undefined as unknown as SelectedTrademarkCandidate[],
        createClient: () => fakeClientFor('900000001'),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SELECTED_CANDIDATES' });
  });

  it('encapsula falha da factory e interrompe antes da busca', async () => {
    const createClient = vi.fn(() => {
      throw new Error('factory indisponível');
    });

    await expect(
      enrichRankedCandidates({
        candidates: [selectedCandidate('900000001')],
        createClient,
      }),
    ).rejects.toMatchObject({ code: 'CLIENT_CREATION_FAILED' });
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it('relocaliza o candidato na primeira origin', async () => {
    const candidate = selectedCandidate('900000001');
    const relocated = searchResult('900000001');
    const detail = processDetail('900000001');
    const client = {
      searchTrademark: vi.fn(async (query: TrademarkSearchQuery) =>
        searchResponse(query, [relocated]),
      ),
      getTrademarkProcess: vi.fn(async () => detail),
    };

    const enriched = await enrichRankedCandidates({
      candidates: [candidate],
      createClient: () => client,
    });

    expect(client.searchTrademark).toHaveBeenCalledTimes(1);
    expect(client.getTrademarkProcess).toHaveBeenCalledWith(relocated);
    expect(enriched[0]?.detail).toBe(detail);
  });

  it('tenta a segunda origin quando a primeira não relocaliza', async () => {
    const first = origin('ALPHA', 'exact', 'full-mark-exact');
    const second = origin('ALPHA', 'radical', 'full-mark-radical');
    const candidate = selectedCandidate('900000001', [first, second]);
    const relocated = searchResult('900000001');
    const searchTrademark = vi
      .fn< CandidateEnrichmentClient['searchTrademark'] >()
      .mockImplementationOnce(async (query) => searchResponse(query, []))
      .mockImplementationOnce(async (query) => searchResponse(query, [relocated]));
    const getTrademarkProcess = vi.fn(async () => processDetail('900000001'));

    const enriched = await enrichRankedCandidates({
      candidates: [candidate],
      createClient: () => ({ searchTrademark, getTrademarkProcess }),
    });

    expect(searchTrademark).toHaveBeenCalledTimes(2);
    expect(enriched[0]?.matchedOrigin).toBe(second);
  });

  it('falha quando todas as origins se esgotam', async () => {
    const candidate = selectedCandidate('900000001', [
      origin('ALPHA', 'exact', 'full-mark-exact'),
      origin('ALPHA', 'radical', 'full-mark-radical'),
    ]);
    const searchTrademark = vi.fn(async (query: TrademarkSearchQuery) =>
      searchResponse(query, []),
    );
    const getTrademarkProcess = vi.fn();

    await expect(
      enrichRankedCandidates({
        candidates: [candidate],
        createClient: () => ({ searchTrademark, getTrademarkProcess }),
      }),
    ).rejects.toMatchObject({ code: 'PROCESS_NOT_RELOCATED' });
  });

  it('rejeita detalhe com processNumber divergente', async () => {
    const candidate = selectedCandidate('900000001');
    const client = fakeClientFor('900000001');
    client.getTrademarkProcess.mockResolvedValue(processDetail('900000999'));

    await expect(
      enrichRankedCandidates({ candidates: [candidate], createClient: () => client }),
    ).rejects.toMatchObject({ code: 'PROCESS_DETAIL_MISMATCH' });
  });

  it('chama a factory uma vez por candidato', async () => {
    const candidates = [
      selectedCandidate('900000001', undefined, 1),
      selectedCandidate('900000002', undefined, 2),
    ];
    const clients = [fakeClientFor('900000001'), fakeClientFor('900000002')];
    const createClient = vi.fn(() => clients.shift()!);

    await enrichRankedCandidates({ candidates, createClient });

    expect(createClient).toHaveBeenCalledTimes(2);
  });

  it('usa clientes diferentes para candidatos diferentes', async () => {
    const candidates = [
      selectedCandidate('900000001', undefined, 1),
      selectedCandidate('900000002', undefined, 2),
    ];
    const firstClient = fakeClientFor('900000001');
    const secondClient = fakeClientFor('900000002');
    const clients = [firstClient, secondClient];

    await enrichRankedCandidates({
      candidates,
      createClient: () => clients.shift()!,
    });

    expect(firstClient.searchTrademark).toHaveBeenCalledTimes(1);
    expect(secondClient.searchTrademark).toHaveBeenCalledTimes(1);
    expect(firstClient).not.toBe(secondClient);
  });

  it('rejeita uma factory que reutiliza a mesma instância', async () => {
    const candidates = [
      selectedCandidate('900000001', undefined, 1),
      selectedCandidate('900000002', undefined, 2),
    ];
    const sharedClient = fakeClientFor('900000001');

    await expect(
      enrichRankedCandidates({
        candidates,
        createClient: () => sharedClient,
      }),
    ).rejects.toMatchObject({ code: 'CLIENT_REUSE_NOT_SUPPORTED' });
  });

  it('executa candidatos e operações sequencialmente', async () => {
    const events: string[] = [];
    let activeCalls = 0;
    let maximumActiveCalls = 0;
    const clients = ['900000001', '900000002'].map((processNumber) => {
      const relocated = searchResult(processNumber);
      return {
        searchTrademark: vi.fn(async (query: TrademarkSearchQuery) => {
          activeCalls += 1;
          maximumActiveCalls = Math.max(maximumActiveCalls, activeCalls);
          events.push(`search:${processNumber}`);
          await Promise.resolve();
          activeCalls -= 1;
          return searchResponse(query, [relocated]);
        }),
        getTrademarkProcess: vi.fn(async () => {
          activeCalls += 1;
          maximumActiveCalls = Math.max(maximumActiveCalls, activeCalls);
          events.push(`detail:${processNumber}`);
          await Promise.resolve();
          activeCalls -= 1;
          return processDetail(processNumber);
        }),
      };
    });
    const createClient = vi.fn(() => {
      const client = clients.shift()!;
      events.push('factory');
      return client;
    });

    await enrichRankedCandidates({
      candidates: [
        selectedCandidate('900000001', undefined, 1),
        selectedCandidate('900000002', undefined, 2),
      ],
      createClient,
    });

    expect(maximumActiveCalls).toBe(1);
    expect(events).toEqual([
      'factory',
      'search:900000001',
      'detail:900000001',
      'factory',
      'search:900000002',
      'detail:900000002',
    ]);
  });

  it('executa search com term e mode exatos da origin', async () => {
    const queryOrigin = origin('THE HAUS', 'exact', 'full-mark-exact');
    const candidate = selectedCandidate('900000001', [queryOrigin]);
    const client = fakeClientFor('900000001');

    await enrichRankedCandidates({ candidates: [candidate], createClient: () => client });

    expect(client.searchTrademark).toHaveBeenCalledWith({
      mark: 'THE HAUS',
      mode: 'exact',
    });
  });

  it('chama detalhe somente depois de localizar o processNumber', async () => {
    const events: string[] = [];
    const relocated = searchResult('900000001');
    const client = {
      searchTrademark: vi.fn(async (query: TrademarkSearchQuery) => {
        events.push('search');
        return searchResponse(query, [relocated]);
      }),
      getTrademarkProcess: vi.fn(async () => {
        events.push('detail');
        return processDetail('900000001');
      }),
    };

    await enrichRankedCandidates({
      candidates: [selectedCandidate('900000001')],
      createClient: () => client,
    });

    expect(events).toEqual(['search', 'detail']);
  });

  it('não chama detalhe quando o processo não é localizado', async () => {
    const searchTrademark = vi.fn(async (query: TrademarkSearchQuery) =>
      searchResponse(query, [searchResult('900000999')]),
    );
    const getTrademarkProcess = vi.fn();

    await expect(
      enrichRankedCandidates({
        candidates: [selectedCandidate('900000001')],
        createClient: () => ({ searchTrademark, getTrademarkProcess }),
      }),
    ).rejects.toMatchObject({ code: 'PROCESS_NOT_RELOCATED' });
    expect(getTrademarkProcess).not.toHaveBeenCalled();
  });

  it('seleciona o resultado por processNumber e não pelo nome', async () => {
    const sameMarkWrongProcess = searchResult('900000999', 'ALPHA');
    const targetProcessDifferentMark = searchResult('900000001', 'BETA');
    const client = {
      searchTrademark: vi.fn(async (query: TrademarkSearchQuery) =>
        searchResponse(query, [sameMarkWrongProcess, targetProcessDifferentMark]),
      ),
      getTrademarkProcess: vi.fn(async () => processDetail('900000001', 'BETA')),
    };

    await enrichRankedCandidates({
      candidates: [selectedCandidate('900000001', undefined, 1, 'ALPHA')],
      createClient: () => client,
    });

    expect(client.getTrademarkProcess).toHaveBeenCalledWith(targetProcessDifferentMark);
  });

  it('interrompe no primeiro erro de busca', async () => {
    const firstClient = {
      searchTrademark: vi.fn(async () => {
        throw new Error('falha de busca simulada');
      }),
      getTrademarkProcess: vi.fn(),
    };
    const secondClient = fakeClientFor('900000002');
    const clients = [firstClient, secondClient];
    const createClient = vi.fn(() => clients.shift()!);

    await expect(
      enrichRankedCandidates({
        candidates: [
          selectedCandidate('900000001', undefined, 1),
          selectedCandidate('900000002', undefined, 2),
        ],
        createClient,
      }),
    ).rejects.toMatchObject({ code: 'SEARCH_FAILED' });
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(secondClient.searchTrademark).not.toHaveBeenCalled();
  });

  it('interrompe no primeiro erro de detalhe', async () => {
    const firstClient = fakeClientFor('900000001');
    firstClient.getTrademarkProcess.mockRejectedValue(new Error('falha de detalhe'));
    const secondClient = fakeClientFor('900000002');
    const clients = [firstClient, secondClient];
    const createClient = vi.fn(() => clients.shift()!);

    await expect(
      enrichRankedCandidates({
        candidates: [
          selectedCandidate('900000001', undefined, 1),
          selectedCandidate('900000002', undefined, 2),
        ],
        createClient,
      }),
    ).rejects.toMatchObject({ code: 'DETAIL_FAILED' });
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(secondClient.searchTrademark).not.toHaveBeenCalled();
  });

  it('deduplica origins idênticas antes de pesquisar', async () => {
    const repeated = origin('ALPHA', 'exact', 'full-mark-exact');
    const second = origin('ALPHA', 'radical', 'full-mark-radical');
    const candidate = selectedCandidate('900000001', [
      repeated,
      { ...repeated },
      second,
    ]);
    const relocated = searchResult('900000001');
    const searchTrademark = vi
      .fn<CandidateEnrichmentClient['searchTrademark']>()
      .mockImplementationOnce(async (query) => searchResponse(query, []))
      .mockImplementationOnce(async (query) => searchResponse(query, [relocated]));
    const getTrademarkProcess = vi.fn(async () => processDetail('900000001'));

    await enrichRankedCandidates({
      candidates: [candidate],
      createClient: () => ({ searchTrademark, getTrademarkProcess }),
    });

    expect(searchTrademark).toHaveBeenCalledTimes(2);
    expect(searchTrademark.mock.calls.map(([query]) => query)).toEqual([
      { mark: 'ALPHA', mode: 'exact' },
      { mark: 'ALPHA', mode: 'radical' },
    ]);
  });

  it('preserva ranking, score, métricas, resultado e origins', async () => {
    const candidate = selectedCandidate('900000001');
    const ranked = candidate.rankedResult;
    const client = fakeClientFor('900000001');

    const enriched = await enrichRankedCandidates({
      candidates: [candidate],
      createClient: () => client,
    });

    expect(enriched[0]).toMatchObject({ rank: 1 });
    expect(enriched[0]?.rankedResult).toBe(ranked);
    expect(enriched[0]?.rankedResult.score).toBe(80);
    expect(enriched[0]?.rankedResult.metrics).toBe(ranked.metrics);
    expect(enriched[0]?.rankedResult.result).toBe(ranked.result);
    expect(enriched[0]?.rankedResult.result.origins).toBe(ranked.result.origins);
  });

  it('retorna a origin exata que relocalizou o processo', async () => {
    const first = origin('ALPHA', 'exact', 'full-mark-exact');
    const matched = origin('ALPHA', 'radical', 'full-mark-radical');
    const candidate = selectedCandidate('900000001', [first, matched]);
    const relocated = searchResult('900000001');
    const searchTrademark = vi
      .fn<CandidateEnrichmentClient['searchTrademark']>()
      .mockImplementationOnce(async (query) => searchResponse(query, []))
      .mockImplementationOnce(async (query) => searchResponse(query, [relocated]));

    const enriched = await enrichRankedCandidates({
      candidates: [candidate],
      createClient: () => ({
        searchTrademark,
        getTrademarkProcess: async () => processDetail('900000001'),
      }),
    });

    expect(enriched[0]?.matchedOrigin).toBe(matched);
  });
});
