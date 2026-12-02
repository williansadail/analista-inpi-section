import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisOutputValidationError,
  AnalysisProviderError,
  AnalysisTransportError,
  analyzeTrademarkApplication,
  buildTrademarkAnalysisEvidenceBundle,
  buildTrademarkAnalysisPrompt,
  DEFAULT_ENRICHMENT_LIMIT,
  DEFAULT_MAX_PETITIONS_PER_CANDIDATE,
  DEFAULT_MAX_PUBLICATIONS_PER_CANDIDATE,
  DEFAULT_MAX_SPECIFICATIONS_PER_CLASS,
  executeTrademarkAnalysisProvider,
  FakeTrademarkAnalysisProvider,
  InpiHttpError,
  MAX_ENRICHMENT_LIMIT,
  TrademarkApplicationError,
  type AnalyzeTrademarkApplicationDependencies,
  type TrademarkAnalysis,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisContextCandidate,
  type TrademarkApplicationOperations,
  type TrademarkPreliminaryAnalysisOutput,
  type TrademarkTechnicalInterpretation,
} from '../../../src/index.js';

interface ContextOptions {
  candidateCount?: number;
  totalCandidates?: number;
  specificationsTotal?: number;
  publicationsTotal?: number;
  petitionsTotal?: number;
  businessDescription?: string;
}

const buildCandidate = (
  index: number,
  options: ContextOptions,
): TrademarkAnalysisContextCandidate => {
  const specificationsTotal = options.specificationsTotal ?? 1;
  const publicationsTotal = options.publicationsTotal ?? 0;
  const petitionsTotal = options.petitionsTotal ?? 0;
  const specifications = Array.from(
    { length: Math.min(specificationsTotal, 3) },
    (_, itemIndex) => `Especificação ${itemIndex + 1}`,
  );
  const publications = Array.from(
    { length: Math.min(publicationsTotal, 3) },
    (_, itemIndex) => ({
      rpi: `${2800 + itemIndex}`,
      publicationDate: '01/01/2024',
      complement: 'Publicação observada',
    }),
  );
  const petitions = Array.from(
    { length: Math.min(petitionsTotal, 3) },
    (_, itemIndex) => ({
      protocolNumber: `85024000000${itemIndex}`,
      date: '02/01/2024',
      service: 'Serviço observado',
      client: 'DADO QUE NÃO DEVE CHEGAR AO RESULTADO PÚBLICO',
    }),
  );

  return {
    rank: index + 1,
    processNumber: `90000000${index + 1}`,
    mark: index === 0 ? 'ALPHA' : `ALPHA ${index + 1}`,
    status: 'Situação observada',
    presentation: 'Nominativa',
    nature: 'Produto e/ou serviço',
    holder: 'TITULAR EXEMPLO',
    filingDate: '01/01/2020',
    nominativeSimilarity: {
      scoreType: 'computational-nominative-similarity',
      score: 100 - index * 10,
      exactMatch: index === 0,
      normalizedExactMatch: index === 0,
      metrics: {
        containment: 1,
        editSimilarity: 1,
        jaroWinkler: 1,
        tokenSimilarity: 1,
      },
    },
    provenance: {
      appearedInExactSearch: true,
      appearedInRadicalSearch: true,
      appearedInCandidateCoreSearch: false,
      origins: [
        { term: 'ALPHA', mode: 'exact', reason: 'full-mark-exact' },
      ],
    },
    classes: [
      {
        code: '09',
        system: 'nice',
        specifications: {
          items: specifications,
          included: specifications.length,
          total: specificationsTotal,
          truncated: specifications.length < specificationsTotal,
        },
      },
    ],
    publications: {
      items: publications,
      included: publications.length,
      total: publicationsTotal,
      truncated: publications.length < publicationsTotal,
    },
    petitions: {
      items: petitions,
      included: petitions.length,
      total: petitionsTotal,
      truncated: petitions.length < petitionsTotal,
    },
  };
};

const buildContext = (
  options: ContextOptions = {},
): TrademarkAnalysisContext => {
  const candidateCount = options.candidateCount ?? 1;
  const totalCandidates = options.totalCandidates ?? candidateCount;
  const candidates = Array.from({ length: candidateCount }, (_, index) =>
    buildCandidate(index, options),
  );

  return {
    schemaVersion: '1.0',
    subject: {
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
      ...(options.businessDescription !== undefined
        ? { businessDescription: options.businessDescription }
        : {}),
    },
    search: {
      plannedQueries: 2,
      occurrences: totalCandidates * 2,
      uniqueResults: totalCandidates,
      candidatesAnalyzed: candidateCount,
    },
    candidates: {
      items: candidates,
      included: candidates.length,
      total: totalCandidates,
      truncated: candidates.length < totalCandidates,
    },
  };
};

const buildOutput = (
  context: TrademarkAnalysisContext,
  assessedCandidates = context.candidates.items.length,
): TrademarkPreliminaryAnalysisOutput => ({
  outputSchemaVersion: '1.0',
  subject: {
    mark: context.subject.mark,
    ...(context.subject.businessDescription !== undefined
      ? { businessDescription: context.subject.businessDescription }
      : {}),
  },
  summary: 'Pré-análise estruturalmente válida.',
  candidates: context.candidates.items
    .slice(0, assessedCandidates)
    .map((candidate) => ({
      rank: candidate.rank,
      processNumber: candidate.processNumber,
      mark: candidate.mark,
      attentionLevel: 'indeterminate',
      rationale: 'Dados insuficientes para conclusão.',
      evidenceReferences: [],
    })),
  favorablePoints: [],
  attentionPoints: [],
  overallAttention: {
    level: 'indeterminate',
    rationale: 'Dados insuficientes para conclusão.',
    factualBasis: [],
  },
  limitations: ['Pré-análise sujeita a revisão humana.'],
});

const buildAnalysis = (
  mark: string,
  uniqueResults: number,
  candidateCount: number,
): TrademarkAnalysis => {
  const plan = {
    originalMark: mark,
    normalizedMark: mark,
    queries: [],
  };
  return {
    input: { mark, enrichmentLimit: Math.max(1, candidateCount) },
    plan,
    execution: {
      plan,
      queries: [],
      uniqueResults: [],
      statistics: {
        totalQueries: 2,
        totalOccurrences: uniqueResults * 2,
        totalUniqueResults: uniqueResults,
      },
    },
    ranking: {
      targetMark: mark,
      normalizedTargetMark: mark,
      results: [],
    },
    selectedCandidates: [],
    enrichedCandidates: [],
    statistics: {
      plannedQueries: 2,
      totalOccurrences: uniqueResults * 2,
      uniqueResults,
      rankedResults: uniqueResults,
      selectedCandidates: candidateCount,
      enrichedCandidates: candidateCount,
    },
    logicalBudget: {
      estimatedEnrichmentCandidates: candidateCount,
      estimatedMaximumRelocationSearches: candidateCount * 2,
      estimatedDetailRequests: candidateCount,
    },
  };
};

const buildInterpretation = (
  candidateCount: number,
): TrademarkTechnicalInterpretation => ({
  targetMark: 'ALPHA',
  normalizedTargetMark: 'ALPHA',
  searchSummary: {
    plannedQueries: 2,
    totalOccurrences: candidateCount * 2,
    uniqueResults: candidateCount,
    rankedResults: candidateCount,
    selectedCandidates: candidateCount,
    enrichedCandidates: candidateCount,
  },
  candidateSummaries: [],
  technicalStatistics: {
    candidateCount,
    exactMatchCount: candidateCount > 0 ? 1 : 0,
    normalizedExactMatchCount: candidateCount > 0 ? 1 : 0,
    averageSimilarityScore: candidateCount > 0 ? 100 : 0,
    highestSimilarityScore: candidateCount > 0 ? 100 : 0,
    totalClassCount: candidateCount,
    candidatesWithMultipleClasses: 0,
  },
});

interface HarnessOptions extends ContextOptions {
  assessedCandidates?: number;
  uniqueResults?: number;
  rawContent?: string;
  providerError?: Error;
}

const createHarness = (options: HarnessOptions = {}) => {
  const context = buildContext(options);
  const candidateCount = options.candidateCount ?? 1;
  const uniqueResults = options.uniqueResults ?? context.candidates.total;
  const analysis = buildAnalysis('ALPHA', uniqueResults, candidateCount);
  const interpretation = buildInterpretation(candidateCount);
  const output = buildOutput(
    context,
    options.assessedCandidates ?? context.candidates.items.length,
  );
  const events: string[] = [];
  const operations = {
    analyzeTrademark: vi.fn(async () => {
      events.push('analyze');
      return analysis;
    }),
    buildEvidenceBundle: vi.fn((receivedAnalysis) => {
      events.push('evidence');
      return buildTrademarkAnalysisEvidenceBundle(receivedAnalysis, {
        collectedAt: '2026-08-16T12:00:00.000Z',
      });
    }),
    interpretTrademarkAnalysis: vi.fn(() => {
      events.push('interpret');
      return interpretation;
    }),
    buildTrademarkAnalysisContext: vi.fn(() => {
      events.push('context');
      return context;
    }),
    buildTrademarkAnalysisPrompt: vi.fn((receivedContext) => {
      events.push('prompt');
      return buildTrademarkAnalysisPrompt(receivedContext);
    }),
    executeTrademarkAnalysisProvider: vi.fn(async (provider, prompt) => {
      events.push('provider');
      return executeTrademarkAnalysisProvider(provider, prompt);
    }),
  } satisfies TrademarkApplicationOperations;
  const provider = new FakeTrademarkAnalysisProvider(
    options.providerError !== undefined
      ? { error: options.providerError }
      : {
          content:
            options.rawContent ?? JSON.stringify(output),
        },
  );
  const dependencies: AnalyzeTrademarkApplicationDependencies = {
    analysis: {
      createSearchClient: () => {
        throw new Error('Cliente de busca não deveria ser criado pelo fake.');
      },
      createEnrichmentClient: () => {
        throw new Error(
          'Cliente de enriquecimento não deveria ser criado pelo fake.',
        );
      },
    },
    provider,
    operations,
  };

  return {
    analysis,
    context,
    dependencies,
    events,
    interpretation,
    operations,
    output,
    provider,
  };
};

describe('analyzeTrademarkApplication', () => {
  it('aceita input válido e retorna o contrato público', async () => {
    const harness = createHarness();

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      harness.dependencies,
    );

    expect(result.subject).toEqual({ mark: 'ALPHA', normalizedMark: 'ALPHA' });
    expect(result.evidence).toMatchObject({
      metadata: {
        evidenceSchemaVersion: '1.0',
        mark: 'ALPHA',
        normalizedMark: 'ALPHA',
      },
    });
    expect(result.preliminaryAnalysis).toEqual(harness.output);
    expect(result.candidates).toHaveLength(1);
  });

  it('faz trim da marca antes da análise sem mutar o input', async () => {
    const harness = createHarness();
    const input = { mark: '  ALPHA  ', enrichmentLimit: 1 };

    await analyzeTrademarkApplication(input, harness.dependencies);

    expect(harness.operations.analyzeTrademark).toHaveBeenCalledWith(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      harness.dependencies.analysis,
    );
    expect(input).toEqual({ mark: '  ALPHA  ', enrichmentLimit: 1 });
  });

  it.each([null, undefined, 123, {}, { mark: '' }, { mark: '   ' }])(
    'rejeita marca ausente ou vazia: %j',
    async (input) => {
      const harness = createHarness();

      await expect(
        analyzeTrademarkApplication(input as never, harness.dependencies),
      ).rejects.toMatchObject({
        name: 'TrademarkApplicationError',
        code: 'INVALID_MARK',
      });
      expect(harness.operations.analyzeTrademark).not.toHaveBeenCalled();
    },
  );

  it('faz trim da descrição empresarial e a encaminha ao contexto', async () => {
    const harness = createHarness({ businessDescription: 'Ensino digital' });

    await analyzeTrademarkApplication(
      {
        mark: 'ALPHA',
        businessDescription: '  Ensino digital  ',
        enrichmentLimit: 1,
      },
      harness.dependencies,
    );

    expect(harness.operations.buildTrademarkAnalysisContext).toHaveBeenCalledWith(
      harness.interpretation,
      expect.objectContaining({ businessDescription: 'Ensino digital' }),
    );
  });

  it('trata descrição empresarial vazia como ausente', async () => {
    const harness = createHarness();

    await analyzeTrademarkApplication(
      { mark: 'ALPHA', businessDescription: '   ' },
      harness.dependencies,
    );

    expect(harness.operations.buildTrademarkAnalysisContext).toHaveBeenCalledWith(
      harness.interpretation,
      { limits: expect.any(Object) },
    );
  });

  it('rejeita descrição empresarial que não seja string', async () => {
    const harness = createHarness();

    await expect(
      analyzeTrademarkApplication(
        { mark: 'ALPHA', businessDescription: 123 } as never,
        harness.dependencies,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_BUSINESS_DESCRIPTION' });
  });

  it('usa enrichmentLimit conservador igual a 1 por padrão', async () => {
    const harness = createHarness();

    await analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies);

    expect(DEFAULT_ENRICHMENT_LIMIT).toBe(1);
    expect(harness.operations.analyzeTrademark).toHaveBeenCalledWith(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      harness.dependencies.analysis,
    );
  });

  it('aceita enrichmentLimit no teto da aplicação', async () => {
    const harness = createHarness({ candidateCount: 3 });

    await expect(
      analyzeTrademarkApplication(
        { mark: 'ALPHA', enrichmentLimit: MAX_ENRICHMENT_LIMIT },
        harness.dependencies,
      ),
    ).resolves.toBeDefined();
  });

  it.each([0, -1, 1.5, MAX_ENRICHMENT_LIMIT + 1, Number.NaN])(
    'rejeita enrichmentLimit fora do limite: %s',
    async (enrichmentLimit) => {
      const harness = createHarness();

      await expect(
        analyzeTrademarkApplication(
          { mark: 'ALPHA', enrichmentLimit },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({ code: 'INVALID_ENRICHMENT_LIMIT' });
      expect(harness.operations.analyzeTrademark).not.toHaveBeenCalled();
    },
  );

  it('coordena todas as etapas uma vez e em sequência', async () => {
    const harness = createHarness();

    await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 1 },
      harness.dependencies,
    );

    expect(harness.events).toEqual([
      'analyze',
      'evidence',
      'interpret',
      'context',
      'prompt',
      'provider',
    ]);
    for (const operation of Object.values(harness.operations)) {
      expect(operation).toHaveBeenCalledTimes(1);
    }
    expect(harness.provider.calls).toHaveLength(1);
  });

  it('usa as operações reais por padrão com análise e provider fake', async () => {
    const context = buildContext({ candidateCount: 0, totalCandidates: 0 });
    const provider = new FakeTrademarkAnalysisProvider({
      content: JSON.stringify(buildOutput(context)),
    });
    const fakeAnalyzeTrademark = vi.fn(async () =>
      buildAnalysis('ALPHA', 0, 0),
    );
    const dependencies: AnalyzeTrademarkApplicationDependencies = {
      analysis: {
        createSearchClient: () => {
          throw new Error('Rede não autorizada.');
        },
        createEnrichmentClient: () => {
          throw new Error('Rede não autorizada.');
        },
      },
      provider,
      operations: { analyzeTrademark: fakeAnalyzeTrademark },
    };

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      dependencies,
    );

    expect(result.summary).toMatchObject({
      mark: 'ALPHA',
      totalUniqueResults: 0,
      analyzedCandidates: 0,
      outputSchemaVersion: '1.0',
    });
    expect(fakeAnalyzeTrademark).toHaveBeenCalledTimes(1);
    expect(provider.calls).toHaveLength(1);
  });

  it('encaminha os objetos produzidos entre as etapas', async () => {
    const harness = createHarness();

    await analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies);

    expect(harness.operations.interpretTrademarkAnalysis).toHaveBeenCalledWith(
      harness.analysis,
    );
    expect(harness.operations.buildEvidenceBundle).toHaveBeenCalledWith(
      harness.analysis,
    );
    expect(harness.operations.buildTrademarkAnalysisPrompt).toHaveBeenCalledWith(
      harness.context,
    );
    expect(
      harness.operations.executeTrademarkAnalysisProvider,
    ).toHaveBeenCalledWith(
      harness.dependencies.provider,
      expect.objectContaining({ promptVersion: '1.0' }),
    );
  });

  it('fornece limites pequenos e explícitos ao context builder', async () => {
    const harness = createHarness({ candidateCount: 3 });

    await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 3 },
      harness.dependencies,
    );

    expect(harness.operations.buildTrademarkAnalysisContext).toHaveBeenCalledWith(
      harness.interpretation,
      {
        limits: {
          maxCandidates: 3,
          maxSpecificationsPerClass:
            DEFAULT_MAX_SPECIFICATIONS_PER_CLASS,
          maxPublicationsPerCandidate:
            DEFAULT_MAX_PUBLICATIONS_PER_CANDIDATE,
          maxPetitionsPerCandidate: DEFAULT_MAX_PETITIONS_PER_CANDIDATE,
        },
      },
    );
  });

  it('passa pelo parser estrito e runtime validator com provider fake', async () => {
    const harness = createHarness();

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );

    expect(result.preliminaryAnalysis.outputSchemaVersion).toBe('1.0');
    expect(result.preliminaryAnalysis.subject.mark).toBe('ALPHA');
  });

  it('resume zero resultados sem afirmar registrabilidade', async () => {
    const harness = createHarness({
      candidateCount: 0,
      totalCandidates: 0,
      uniqueResults: 0,
    });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );

    expect(result.summary).toMatchObject({
      totalUniqueResults: 0,
      selectedCandidates: 0,
      enrichedCandidates: 0,
      analyzedCandidates: 0,
    });
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toContain(
      'Nenhum resultado foi encontrado; isso não garante registrabilidade.',
    );
  });

  it('mapeia um candidato para um resumo público', async () => {
    const harness = createHarness({ candidateCount: 1 });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );

    expect(result.candidates[0]).toMatchObject({
      rank: 1,
      processNumber: '900000001',
      mark: 'ALPHA',
      similarity: {
        scoreType: 'computational-nominative-similarity',
        exactMatch: true,
      },
    });
  });

  it('preserva múltiplos candidatos dentro do limite', async () => {
    const harness = createHarness({ candidateCount: 3 });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 3 },
      harness.dependencies,
    );

    expect(result.candidates).toHaveLength(3);
    expect(result.summary).toMatchObject({
      selectedCandidates: 3,
      enrichedCandidates: 3,
      analyzedCandidates: 3,
    });
  });

  it('reflete truncamento de especificações, publicações e petições', async () => {
    const harness = createHarness({
      specificationsTotal: 4,
      publicationsTotal: 4,
      petitionsTotal: 4,
    });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );

    expect(result.summary.contextTruncated).toBe(true);
    expect(result.candidates[0]).toMatchObject({
      dataTruncated: true,
      publications: { included: 3, total: 4, truncated: true },
      petitions: { included: 3, total: 4, truncated: true },
    });
    expect(result.candidates[0]?.classes[0]).toMatchObject({
      totalSpecifications: 4,
      specificationsTruncated: true,
    });
  });

  it('reflete truncamento da coleção de candidatos', async () => {
    const harness = createHarness({ candidateCount: 1, totalCandidates: 2 });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );

    expect(result.summary.contextTruncated).toBe(true);
    expect(result.warnings).toContain(
      'O contexto foi limitado pelos tetos da aplicação; coleções truncadas não representam o conteúdo completo.',
    );
  });

  it('avisa quando o output não avalia todos os candidatos do contexto', async () => {
    const harness = createHarness({ candidateCount: 2, assessedCandidates: 1 });

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 2 },
      harness.dependencies,
    );

    expect(result.summary.analyzedCandidates).toBe(1);
    expect(result.warnings).toContain(
      'A análise preliminar não avaliou todos os candidatos presentes no contexto.',
    );
  });

  it('propaga erro do INPI sem encapsular', async () => {
    const harness = createHarness();
    const cause = new InpiHttpError('NETWORK_ERROR', 'INPI indisponível.');
    harness.operations.analyzeTrademark.mockRejectedValue(cause);

    await expect(
      analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies),
    ).rejects.toBe(cause);
    expect(harness.operations.interpretTrademarkAnalysis).not.toHaveBeenCalled();
  });

  it('propaga erro do provider sem retry', async () => {
    const cause = new AnalysisProviderError(
      'PROVIDER_GENERATION_FAILED',
      'Provider indisponível.',
    );
    const harness = createHarness({ providerError: cause });

    await expect(
      analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies),
    ).rejects.toBe(cause);
    expect(harness.provider.calls).toHaveLength(1);
  });

  it('propaga erro de transporte sem auto-repair', async () => {
    const harness = createHarness({ rawContent: '{invalid}' });

    await expect(
      analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies),
    ).rejects.toBeInstanceOf(AnalysisTransportError);
    expect(harness.provider.calls).toHaveLength(1);
  });

  it('propaga erro de runtime validation', async () => {
    const harness = createHarness({ rawContent: '{}' });

    await expect(
      analyzeTrademarkApplication({ mark: 'ALPHA' }, harness.dependencies),
    ).rejects.toBeInstanceOf(AnalysisOutputValidationError);
    expect(harness.provider.calls).toHaveLength(1);
  });

  it('não muta nenhum campo do input', async () => {
    const harness = createHarness({ businessDescription: 'Ensino digital' });
    const input = {
      mark: ' ALPHA ',
      businessDescription: ' Ensino digital ',
      enrichmentLimit: 1,
    };
    const original = structuredClone(input);

    await analyzeTrademarkApplication(input, harness.dependencies);

    expect(input).toEqual(original);
  });

  it('é determinístico para inputs e fakes equivalentes', async () => {
    const firstHarness = createHarness({ candidateCount: 2 });
    const secondHarness = createHarness({ candidateCount: 2 });
    const input = { mark: 'ALPHA', enrichmentLimit: 2 };

    const first = await analyzeTrademarkApplication(
      input,
      firstHarness.dependencies,
    );
    const second = await analyzeTrademarkApplication(
      input,
      secondHarness.dependencies,
    );

    expect(second).toEqual(first);
  });

  it('não usa rede com operações e provider fake', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const harness = createHarness();
      await analyzeTrademarkApplication(
        { mark: 'ALPHA' },
        harness.dependencies,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('aceita qualquer provider compatível sem provider concreto obrigatório', async () => {
    const harness = createHarness();
    const generate = vi.fn(async () => ({
      content: JSON.stringify(harness.output),
    }));

    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      { ...harness.dependencies, provider: { generate } },
    );

    expect(result.preliminaryAnalysis).toEqual(harness.output);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('produz resultado público serializável em JSON', async () => {
    const harness = createHarness({ candidateCount: 2 });
    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA', enrichmentLimit: 2 },
      harness.dependencies,
    );

    expect(() => JSON.stringify(result)).not.toThrow();
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('não expõe campos ou objetos privados no resultado público', async () => {
    const harness = createHarness({ petitionsTotal: 1 });
    const result = await analyzeTrademarkApplication(
      { mark: 'ALPHA' },
      harness.dependencies,
    );
    const forbiddenKeys = new Set([
      'codpedido',
      'cookie',
      'cookies',
      'session',
      'href',
      'rawhtml',
      'weakmap',
      'client',
      'createclient',
      'apikey',
      'sourcedetail',
    ]);
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      if (typeof value !== 'object' || value === null) {
        return;
      }
      for (const [key, child] of Object.entries(value)) {
        expect(forbiddenKeys.has(key.toLowerCase())).toBe(false);
        visit(child);
      }
    };

    visit(result);
    expect(JSON.stringify(result)).not.toContain(
      'DADO QUE NÃO DEVE CHEGAR AO RESULTADO PÚBLICO',
    );
  });

  it('rejeita dependências inválidas na fronteira', async () => {
    await expect(
      analyzeTrademarkApplication(
        { mark: 'ALPHA' },
        {} as AnalyzeTrademarkApplicationDependencies,
      ),
    ).rejects.toBeInstanceOf(TrademarkApplicationError);
  });
});
