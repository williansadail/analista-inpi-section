import type { TrademarkPublication } from '../inpi/types/trademark-process.types.js';
import type { TrademarkTechnicalInterpretation } from '../technical-interpretation/technical-interpretation.types.js';
import { AnalysisContextError } from './analysis-context.error.js';
import type {
  AnalysisContextCollection,
  BuildTrademarkAnalysisContextInput,
  TrademarkAnalysisContext,
  TrademarkAnalysisContextCandidate,
  TrademarkAnalysisContextClass,
  TrademarkAnalysisContextPublication,
} from './analysis-context.types.js';

const SCHEMA_VERSION = '1.0' as const;

const limitCollection = <T, U>(
  source: readonly T[],
  limit: number,
  map: (item: T) => U,
): AnalysisContextCollection<U> => {
  const items = source.slice(0, limit).map(map);
  return {
    items,
    included: items.length,
    total: source.length,
    truncated: items.length < source.length,
  };
};

const normalizeBusinessDescription = (description: string) =>
  description.replace(/\s+/gu, ' ').trim();

const validateInterpretation = (
  interpretation: TrademarkTechnicalInterpretation,
) => {
  if (
    !interpretation ||
    typeof interpretation !== 'object' ||
    typeof interpretation.targetMark !== 'string' ||
    typeof interpretation.normalizedTargetMark !== 'string' ||
    !interpretation.searchSummary ||
    !Array.isArray(interpretation.candidateSummaries) ||
    !interpretation.technicalStatistics
  ) {
    throw new AnalysisContextError(
      'INVALID_INTERPRETATION',
      'A interpretação técnica informada é inválida.',
    );
  }
};

const validateInput = (input: BuildTrademarkAnalysisContextInput) => {
  if (
    !input ||
    typeof input !== 'object' ||
    !input.limits ||
    typeof input.limits !== 'object' ||
    (input.businessDescription !== undefined &&
      typeof input.businessDescription !== 'string')
  ) {
    throw new AnalysisContextError(
      'INVALID_INPUT',
      'O input do contexto e seus limites devem ser informados.',
    );
  }

  for (const [name, value] of Object.entries(input.limits)) {
    if (!Number.isInteger(value) || value < 0) {
      throw new AnalysisContextError(
        'INVALID_LIMIT',
        `O limite ${name} deve ser um número inteiro maior ou igual a zero.`,
      );
    }
  }
  const requiredLimitNames = [
    'maxCandidates',
    'maxSpecificationsPerClass',
    'maxPublicationsPerCandidate',
    'maxPetitionsPerCandidate',
  ] as const;
  if (
    requiredLimitNames.some(
      (name) => !Object.hasOwn(input.limits, name),
    )
  ) {
    throw new AnalysisContextError(
      'INVALID_INPUT',
      'Todos os limites do contexto são obrigatórios.',
    );
  }
};

const mapClass = (
  item: TrademarkTechnicalInterpretation['candidateSummaries'][number]['facts']['classes'][number],
  maxSpecifications: number,
): TrademarkAnalysisContextClass => ({
  code: item.code,
  system: item.system,
  ...(item.edition !== undefined ? { edition: item.edition } : {}),
  ...(item.status !== undefined ? { status: item.status } : {}),
  specifications: limitCollection(
    item.specifications,
    maxSpecifications,
    (specification) => specification,
  ),
});

const mapPublication = (
  publication: TrademarkPublication,
): TrademarkAnalysisContextPublication => ({
  rpi: publication.rpi,
  publicationDate: publication.date,
  ...(publication.dispatchCode !== undefined
    ? { dispatchCode: publication.dispatchCode }
    : {}),
  ...(publication.dispatchDescription !== undefined
    ? { dispatchDescription: publication.dispatchDescription }
    : {}),
  complement: publication.complement,
});

const mapCandidate = (
  candidate: TrademarkTechnicalInterpretation['candidateSummaries'][number],
  input: BuildTrademarkAnalysisContextInput,
): TrademarkAnalysisContextCandidate => {
  const { facts, nominativeSimilarity, provenance } = candidate;
  const metrics = nominativeSimilarity.similarityMetrics;

  return {
    rank: candidate.rank,
    processNumber: facts.processNumber,
    mark: facts.mark,
    status: facts.statusRaw,
    presentation: facts.presentation,
    nature: facts.nature,
    holder: facts.holder,
    filingDate: facts.filingDate,
    ...(facts.concessionDate !== undefined
      ? { concessionDate: facts.concessionDate }
      : {}),
    ...(facts.validityDate !== undefined
      ? { validityDate: facts.validityDate }
      : {}),
    ...(facts.representative !== undefined
      ? { representative: facts.representative }
      : {}),
    nominativeSimilarity: {
      scoreType: 'computational-nominative-similarity',
      score: nominativeSimilarity.similarityScore,
      exactMatch: metrics.exactMatch,
      normalizedExactMatch: metrics.normalizedExactMatch,
      metrics: {
        containment: metrics.containment,
        editSimilarity: metrics.editSimilarity,
        jaroWinkler: metrics.jaroWinkler,
        tokenSimilarity: metrics.tokenSimilarity,
      },
    },
    provenance: {
      appearedInExactSearch: provenance.appearedInExactSearch,
      appearedInRadicalSearch: provenance.appearedInRadicalSearch,
      appearedInCandidateCoreSearch:
        provenance.appearedInCandidateCoreSearch,
      origins: provenance.origins.map(({ term, mode, reason }) => ({
        term,
        mode,
        reason,
      })),
    },
    classes: facts.classes.map((item) =>
      mapClass(item, input.limits.maxSpecificationsPerClass),
    ),
    publications: limitCollection(
      facts.publications,
      input.limits.maxPublicationsPerCandidate,
      mapPublication,
    ),
    petitions: limitCollection(
      facts.petitions,
      input.limits.maxPetitionsPerCandidate,
      ({ protocolNumber, date, service, client }) => ({
        protocolNumber,
        date,
        service,
        client,
      }),
    ),
  };
};

export const buildTrademarkAnalysisContext = (
  interpretation: TrademarkTechnicalInterpretation,
  input: BuildTrademarkAnalysisContextInput,
): TrademarkAnalysisContext => {
  validateInterpretation(interpretation);
  validateInput(input);

  const normalizedBusinessDescription =
    input.businessDescription === undefined
      ? undefined
      : normalizeBusinessDescription(input.businessDescription);

  return {
    schemaVersion: SCHEMA_VERSION,
    subject: {
      mark: interpretation.targetMark,
      normalizedMark: interpretation.normalizedTargetMark,
      ...(normalizedBusinessDescription
        ? { businessDescription: normalizedBusinessDescription }
        : {}),
    },
    search: {
      plannedQueries: interpretation.searchSummary.plannedQueries,
      occurrences: interpretation.searchSummary.totalOccurrences,
      uniqueResults: interpretation.searchSummary.uniqueResults,
      candidatesAnalyzed:
        interpretation.technicalStatistics.candidateCount,
    },
    candidates: limitCollection(
      interpretation.candidateSummaries,
      input.limits.maxCandidates,
      (candidate) => mapCandidate(candidate, input),
    ),
  };
};
