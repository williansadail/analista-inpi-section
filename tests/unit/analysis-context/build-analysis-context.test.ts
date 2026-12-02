import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisContextError,
  buildTrademarkAnalysisContext,
  type TrademarkAnalysisContextLimits,
  type TrademarkClass,
  type TrademarkPetition,
  type TrademarkProcessDetail,
  type TrademarkPublication,
  type TrademarkResultOrigin,
  type TrademarkTechnicalCandidateSummary,
  type TrademarkTechnicalInterpretation,
} from '../../../src/index.js';

const exactOrigin: TrademarkResultOrigin = {
  term: 'ALPHA',
  mode: 'exact',
  reason: 'full-mark-exact',
};
const radicalOrigin: TrademarkResultOrigin = {
  term: 'ALPHA',
  mode: 'radical',
  reason: 'full-mark-radical',
};
const coreOrigin: TrademarkResultOrigin = {
  term: 'CORE',
  mode: 'radical',
  reason: 'candidate-core',
};

const defaultLimits: TrademarkAnalysisContextLimits = {
  maxCandidates: 10,
  maxSpecificationsPerClass: 10,
  maxPublicationsPerCandidate: 10,
  maxPetitionsPerCandidate: 10,
};

const buildClass = (
  overrides: Partial<TrademarkClass> = {},
): TrademarkClass => ({
  code: '09',
  system: 'nice',
  edition: '12',
  status: 'Ativa',
  specifications: ['Software', 'Aplicativos', 'Plataformas digitais'],
  ...overrides,
});

const buildPublication = (index: number): TrademarkPublication => ({
  rpi: `${2800 + index}`,
  date: `0${index + 1}/01/2024`,
  dispatchCode: `${100 + index}`,
  dispatchDescription: `Despacho ${index + 1}`,
  complement: `Complemento ${index + 1}`,
});

const buildPetition = (index: number): TrademarkPetition => ({
  protocolNumber: `85024000000${index + 1}`,
  date: `0${index + 1}/02/2024`,
  service: `Serviço ${index + 1}`,
  client: `CLIENTE ${index + 1}`,
});

interface CandidateOptions {
  mark?: string;
  origins?: TrademarkResultOrigin[];
  classes?: TrademarkClass[];
  publications?: TrademarkPublication[];
  petitions?: TrademarkPetition[];
  optionalFields?: boolean;
}

const buildCandidate = (
  index: number,
  options: CandidateOptions = {},
): TrademarkTechnicalCandidateSummary => {
  const processNumber = `90000000${index + 1}`;
  const mark = options.mark ?? `ALPHA ${index + 1}`;
  const classes = options.classes ?? [buildClass()];
  const publications = options.publications ?? [buildPublication(0)];
  const petitions = options.petitions ?? [buildPetition(0)];
  const origins = options.origins ?? [exactOrigin, radicalOrigin, coreOrigin];
  const detail: TrademarkProcessDetail = {
    processNumber,
    mark,
    status: 'Registro em vigor',
    presentation: 'Nominativa',
    nature: 'Produto e/ou serviço',
    holder: `TITULAR ${index + 1}`,
    filingDate: '01/01/2020',
    ...(options.optionalFields
      ? {
          concessionDate: '01/01/2022',
          validityDate: '01/01/2032',
          representative: 'REPRESENTANTE EXEMPLO',
        }
      : {}),
    classes,
    publications,
    petitions,
  };

  return {
    rank: index + 1,
    facts: {
      processNumber,
      mark,
      statusRaw: detail.status,
      presentation: detail.presentation,
      nature: detail.nature,
      holder: detail.holder,
      filingDate: detail.filingDate,
      ...(detail.concessionDate !== undefined
        ? { concessionDate: detail.concessionDate }
        : {}),
      ...(detail.validityDate !== undefined
        ? { validityDate: detail.validityDate }
        : {}),
      ...(detail.representative !== undefined
        ? { representative: detail.representative }
        : {}),
      classes,
      publications,
      petitions,
    },
    nominativeSimilarity: {
      candidateMark: mark,
      similarityScore: 100 - index * 10,
      similarityMetrics: {
        exactMatch: index === 0,
        normalizedExactMatch: index <= 1,
        containment: 1 - index * 0.1,
        editSimilarity: 1 - index * 0.1,
        jaroWinkler: 1 - index * 0.05,
        tokenSimilarity: 1 - index * 0.1,
      },
    },
    provenance: {
      origins,
      appearedInExactSearch: origins.some(({ mode }) => mode === 'exact'),
      appearedInRadicalSearch: origins.some(({ mode }) => mode === 'radical'),
      appearedInCandidateCoreSearch: origins.some(
        ({ reason }) => reason === 'candidate-core',
      ),
    },
    derivedSignals: {
      classCount: classes.length,
      hasMultipleClasses: classes.length > 1,
      publicationsCount: publications.length,
      petitionsCount: petitions.length,
    },
    sourceDetail: detail,
  };
};

const buildInterpretation = (
  candidates: TrademarkTechnicalCandidateSummary[] = [buildCandidate(0)],
): TrademarkTechnicalInterpretation => ({
  targetMark: 'ALPHA',
  normalizedTargetMark: 'ALPHA',
  searchSummary: {
    plannedQueries: 3,
    totalOccurrences: candidates.length * 2,
    uniqueResults: candidates.length,
    rankedResults: candidates.length,
    selectedCandidates: candidates.length,
    enrichedCandidates: candidates.length,
  },
  candidateSummaries: candidates,
  technicalStatistics: {
    candidateCount: candidates.length,
    exactMatchCount: candidates.filter(
      ({ nominativeSimilarity }) =>
        nominativeSimilarity.similarityMetrics.exactMatch,
    ).length,
    normalizedExactMatchCount: candidates.filter(
      ({ nominativeSimilarity }) =>
        nominativeSimilarity.similarityMetrics.normalizedExactMatch,
    ).length,
    averageSimilarityScore:
      candidates.length === 0
        ? 0
        : candidates.reduce(
            (total, { nominativeSimilarity }) =>
              total + nominativeSimilarity.similarityScore,
            0,
          ) / candidates.length,
    highestSimilarityScore:
      candidates.length === 0
        ? 0
        : Math.max(
            ...candidates.map(
              ({ nominativeSimilarity }) =>
                nominativeSimilarity.similarityScore,
            ),
          ),
    totalClassCount: candidates.reduce(
      (total, { facts }) => total + facts.classes.length,
      0,
    ),
    candidatesWithMultipleClasses: candidates.filter(
      ({ facts }) => facts.classes.length > 1,
    ).length,
  },
});

const buildContext = (
  interpretation = buildInterpretation(),
  limits: TrademarkAnalysisContextLimits = defaultLimits,
  businessDescription?: string,
) =>
  buildTrademarkAnalysisContext(interpretation, {
    limits,
    ...(businessDescription !== undefined ? { businessDescription } : {}),
  });

describe('buildTrademarkAnalysisContext', () => {
  it('constrói contexto com um candidato', () => {
    const context = buildContext();

    expect(context.candidates.items).toHaveLength(1);
    expect(context.candidates.items[0]).toMatchObject({
      rank: 1,
      processNumber: '900000001',
      mark: 'ALPHA 1',
      status: 'Registro em vigor',
      presentation: 'Nominativa',
      nature: 'Produto e/ou serviço',
      holder: 'TITULAR 1',
      filingDate: '01/01/2020',
    });
  });

  it('constrói contexto com múltiplos candidatos', () => {
    const context = buildContext(
      buildInterpretation([buildCandidate(0), buildCandidate(1)]),
    );

    expect(context.candidates.items).toHaveLength(2);
  });

  it('respeita maxCandidates', () => {
    const interpretation = buildInterpretation([
      buildCandidate(0),
      buildCandidate(1),
      buildCandidate(2),
    ]);

    expect(
      buildContext(interpretation, { ...defaultLimits, maxCandidates: 2 })
        .candidates.items,
    ).toHaveLength(2);
  });

  it('expõe metadados do truncamento de candidatos', () => {
    const interpretation = buildInterpretation([
      buildCandidate(0),
      buildCandidate(1),
      buildCandidate(2),
    ]);

    expect(
      buildContext(interpretation, { ...defaultLimits, maxCandidates: 2 })
        .candidates,
    ).toMatchObject({ included: 2, total: 3, truncated: true });
  });

  it('preserva múltiplas classes na ordem original', () => {
    const classes = [
      buildClass({ code: '42' }),
      buildClass({ code: '38.10', system: 'national' }),
    ];
    const context = buildContext(
      buildInterpretation([buildCandidate(0, { classes })]),
    );

    expect(context.candidates.items[0]?.classes.map(({ code }) => code)).toEqual(
      ['42', '38.10'],
    );
  });

  it('preserva code, system, edition e status de cada classe', () => {
    const item = buildClass({
      code: '35',
      system: 'nice',
      edition: '11',
      status: 'Situação observada',
    });

    expect(
      buildContext(buildInterpretation([buildCandidate(0, { classes: [item] })]))
        .candidates.items[0]?.classes[0],
    ).toMatchObject({
      code: '35',
      system: 'nice',
      edition: '11',
      status: 'Situação observada',
    });
  });

  it('omite edition e status ausentes da classe', () => {
    const item: TrademarkClass = {
      code: '09',
      system: 'nice',
      specifications: ['Software'],
    };
    const output = buildContext(
      buildInterpretation([buildCandidate(0, { classes: [item] })]),
    ).candidates.items[0]?.classes[0];

    expect(output).not.toHaveProperty('edition');
    expect(output).not.toHaveProperty('status');
  });

  it('trunca especificações por classe', () => {
    const context = buildContext(buildInterpretation(), {
      ...defaultLimits,
      maxSpecificationsPerClass: 2,
    });

    expect(context.candidates.items[0]?.classes[0]?.specifications).toEqual({
      items: ['Software', 'Aplicativos'],
      included: 2,
      total: 3,
      truncated: true,
    });
  });

  it('trunca publicações por candidato', () => {
    const publications = [
      buildPublication(0),
      buildPublication(1),
      buildPublication(2),
    ];
    const context = buildContext(
      buildInterpretation([buildCandidate(0, { publications })]),
      { ...defaultLimits, maxPublicationsPerCandidate: 1 },
    );

    expect(context.candidates.items[0]?.publications).toMatchObject({
      included: 1,
      total: 3,
      truncated: true,
    });
  });

  it('reduz publicações aos campos factuais previstos', () => {
    const publication = buildContext().candidates.items[0]?.publications.items[0];

    expect(publication).toEqual({
      rpi: '2800',
      publicationDate: '01/01/2024',
      dispatchCode: '100',
      dispatchDescription: 'Despacho 1',
      complement: 'Complemento 1',
    });
  });

  it('trunca petições por candidato', () => {
    const petitions = [buildPetition(0), buildPetition(1), buildPetition(2)];
    const context = buildContext(
      buildInterpretation([buildCandidate(0, { petitions })]),
      { ...defaultLimits, maxPetitionsPerCandidate: 2 },
    );

    expect(context.candidates.items[0]?.petitions).toMatchObject({
      included: 2,
      total: 3,
      truncated: true,
    });
  });

  it('reduz petições aos campos factuais previstos', () => {
    expect(buildContext().candidates.items[0]?.petitions.items[0]).toEqual({
      protocolNumber: '850240000001',
      date: '01/02/2024',
      service: 'Serviço 1',
      client: 'CLIENTE 1',
    });
  });

  it('marca coleções não truncadas com totais explícitos', () => {
    const candidate = buildContext().candidates.items[0];

    expect(candidate?.classes[0]?.specifications).toMatchObject({
      included: 3,
      total: 3,
      truncated: false,
    });
    expect(candidate?.publications).toMatchObject({
      included: 1,
      total: 1,
      truncated: false,
    });
    expect(candidate?.petitions).toMatchObject({
      included: 1,
      total: 1,
      truncated: false,
    });
  });

  it('mantém total original quando a coleção é truncada', () => {
    const classes = [
      buildClass({ specifications: ['A', 'B', 'C', 'D'] }),
    ];
    const output = buildContext(
      buildInterpretation([buildCandidate(0, { classes })]),
      { ...defaultLimits, maxSpecificationsPerClass: 1 },
    ).candidates.items[0]?.classes[0]?.specifications;

    expect(output?.total).toBe(4);
  });

  it('omite campos opcionais ausentes', () => {
    const candidate = buildContext().candidates.items[0];

    expect(candidate).not.toHaveProperty('concessionDate');
    expect(candidate).not.toHaveProperty('validityDate');
    expect(candidate).not.toHaveProperty('representative');
  });

  it('preserva campos opcionais presentes', () => {
    const candidate = buildContext(
      buildInterpretation([buildCandidate(0, { optionalFields: true })]),
    ).candidates.items[0];

    expect(candidate).toMatchObject({
      concessionDate: '01/01/2022',
      validityDate: '01/01/2032',
      representative: 'REPRESENTANTE EXEMPLO',
    });
  });

  it('preserva score e métricas nominativas', () => {
    const similarity = buildContext().candidates.items[0]?.nominativeSimilarity;

    expect(similarity).toMatchObject({
      score: 100,
      exactMatch: true,
      normalizedExactMatch: true,
      metrics: {
        containment: 1,
        editSimilarity: 1,
        jaroWinkler: 1,
        tokenSimilarity: 1,
      },
    });
  });

  it('rotula o score como similaridade nominativa computacional', () => {
    expect(
      buildContext().candidates.items[0]?.nominativeSimilarity.scoreType,
    ).toBe('computational-nominative-similarity');
  });

  it('preserva flags e origins reduzidas de proveniência', () => {
    expect(buildContext().candidates.items[0]?.provenance).toEqual({
      appearedInExactSearch: true,
      appearedInRadicalSearch: true,
      appearedInCandidateCoreSearch: true,
      origins: [exactOrigin, radicalOrigin, coreOrigin],
    });
  });

  it('inclui descrição do negócio sem alterar seu conteúdo', () => {
    expect(buildContext(undefined, defaultLimits, 'Cursos de idiomas').subject)
      .toHaveProperty('businessDescription', 'Cursos de idiomas');
  });

  it('omite descrição do negócio ausente', () => {
    expect(buildContext().subject).not.toHaveProperty('businessDescription');
  });

  it('normaliza apenas whitespace da descrição do negócio', () => {
    const context = buildContext(
      undefined,
      defaultLimits,
      '  Cursos\n  de\tidiomas. Não traduzir!  ',
    );

    expect(context.subject.businessDescription).toBe(
      'Cursos de idiomas. Não traduzir!',
    );
  });

  it('omite descrição composta apenas por whitespace', () => {
    expect(buildContext(undefined, defaultLimits, ' \n\t ').subject).not
      .toHaveProperty('businessDescription');
  });

  it('preserva a ordem original dos candidatos', () => {
    const candidates = [
      buildCandidate(0, { mark: 'PRIMEIRO' }),
      buildCandidate(1, { mark: 'SEGUNDO' }),
      buildCandidate(2, { mark: 'TERCEIRO' }),
    ];

    expect(
      buildContext(buildInterpretation(candidates)).candidates.items.map(
        ({ mark }) => mark,
      ),
    ).toEqual(['PRIMEIRO', 'SEGUNDO', 'TERCEIRO']);
  });

  it('declara schemaVersion 1.0', () => {
    expect(buildContext().schemaVersion).toBe('1.0');
  });

  it('deriva a marca alvo somente da interpretação', () => {
    expect(buildContext().subject).toMatchObject({
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
    });
  });

  it('expõe somente o resumo de busca necessário', () => {
    expect(buildContext().search).toEqual({
      plannedQueries: 3,
      occurrences: 2,
      uniqueResults: 1,
      candidatesAnalyzed: 1,
    });
  });

  it('aceita interpretação sem candidatos', () => {
    const context = buildContext(buildInterpretation([]));

    expect(context.candidates).toEqual({
      items: [],
      included: 0,
      total: 0,
      truncated: false,
    });
  });

  it.each<keyof TrademarkAnalysisContextLimits>([
    'maxCandidates',
    'maxSpecificationsPerClass',
    'maxPublicationsPerCandidate',
    'maxPetitionsPerCandidate',
  ])('aceita zero no limite %s', (name) => {
    expect(() =>
      buildContext(buildInterpretation(), { ...defaultLimits, [name]: 0 }),
    ).not.toThrow();
  });

  it.each<keyof TrademarkAnalysisContextLimits>([
    'maxCandidates',
    'maxSpecificationsPerClass',
    'maxPublicationsPerCandidate',
    'maxPetitionsPerCandidate',
  ])('rejeita limite negativo em %s', (name) => {
    expect(() =>
      buildContext(buildInterpretation(), { ...defaultLimits, [name]: -1 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LIMIT' }));
  });

  it.each<keyof TrademarkAnalysisContextLimits>([
    'maxCandidates',
    'maxSpecificationsPerClass',
    'maxPublicationsPerCandidate',
    'maxPetitionsPerCandidate',
  ])('rejeita limite não inteiro em %s', (name) => {
    expect(() =>
      buildContext(buildInterpretation(), { ...defaultLimits, [name]: 1.5 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LIMIT' }));
  });

  it('rejeita limites ausentes sem aplicar defaults silenciosos', () => {
    expect(() =>
      buildTrademarkAnalysisContext(buildInterpretation(), {
        limits: { maxCandidates: 1 } as TrademarkAnalysisContextLimits,
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });

  it('rejeita interpretação inválida', () => {
    expect(() =>
      buildTrademarkAnalysisContext({} as TrademarkTechnicalInterpretation, {
        limits: defaultLimits,
      }),
    ).toThrowError(AnalysisContextError);
  });

  it('rejeita input inválido', () => {
    expect(() =>
      buildTrademarkAnalysisContext(buildInterpretation(), undefined as never),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });

  it('é determinístico para a mesma interpretação e input', () => {
    const interpretation = buildInterpretation([
      buildCandidate(0),
      buildCandidate(1),
    ]);

    expect(buildContext(interpretation)).toEqual(buildContext(interpretation));
  });

  it('produz somente estruturas JSON-safe', () => {
    const context = buildContext(
      buildInterpretation([buildCandidate(0, { optionalFields: true })]),
    );

    expect(JSON.parse(JSON.stringify(context))).toEqual(context);
  });

  it('não serializa metadados internos mesmo se existirem na origem', () => {
    const interpretation = buildInterpretation();
    const candidate = interpretation.candidateSummaries[0];
    if (!candidate) {
      throw new Error('Fixture sem candidato.');
    }
    Object.assign(candidate.sourceDetail, {
      CodPedido: 'SEGREDO',
      generation: 99,
      cookie: 'tracking=value',
      session: 'PHPSESSID',
      href: 'https://interno.invalid/detalhe',
    });
    Object.assign(interpretation, {
      WeakMap: 'interno',
      createClient: 'interno',
      InpiHttpClient: 'interno',
    });

    const serialized = JSON.stringify(buildContext(interpretation));

    for (const forbidden of [
      'CodPedido',
      'WeakMap',
      'generation',
      'cookie',
      'session',
      'PHPSESSID',
      'href',
      'createClient',
      'InpiHttpClient',
      'interno.invalid',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('não realiza chamada externa', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      buildContext();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
