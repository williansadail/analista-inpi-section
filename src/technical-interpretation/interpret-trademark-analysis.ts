import type { EnrichedTrademarkCandidate } from '../candidate-enrichment/candidate-enrichment.types.js';
import type {
  TrademarkClass,
  TrademarkPetition,
  TrademarkPublication,
} from '../inpi/types/trademark-process.types.js';
import type { TrademarkResultOrigin } from '../search-execution/trademark-search-execution.types.js';
import type { TrademarkAnalysis } from '../trademark-analysis/trademark-analysis.types.js';
import { TechnicalInterpretationError } from './technical-interpretation.error.js';
import type {
  TrademarkTechnicalCandidateSummary,
  TrademarkTechnicalInterpretation,
} from './technical-interpretation.types.js';

const originIdentity = (origin: TrademarkResultOrigin) =>
  JSON.stringify([origin.term, origin.mode, origin.reason]);

const cloneClass = (item: TrademarkClass): TrademarkClass => ({
  code: item.code,
  system: item.system,
  ...(item.edition !== undefined ? { edition: item.edition } : {}),
  ...(item.status !== undefined ? { status: item.status } : {}),
  specifications: [...item.specifications],
});

const clonePublication = (
  publication: TrademarkPublication,
): TrademarkPublication => ({ ...publication });

const clonePetition = (petition: TrademarkPetition): TrademarkPetition => ({
  ...petition,
});

const validateAnalysisShape = (analysis: TrademarkAnalysis) => {
  if (
    !analysis ||
    typeof analysis !== 'object' ||
    !analysis.input ||
    typeof analysis.input.mark !== 'string' ||
    !analysis.ranking ||
    !Array.isArray(analysis.ranking.results) ||
    !analysis.statistics ||
    !Array.isArray(analysis.selectedCandidates) ||
    !Array.isArray(analysis.enrichedCandidates)
  ) {
    throw new TechnicalInterpretationError(
      'INVALID_ANALYSIS',
      'A análise deve conter ranking, seleção e enriquecimento válidos.',
    );
  }
  if (analysis.ranking.targetMark !== analysis.input.mark) {
    throw new TechnicalInterpretationError(
      'INVALID_ANALYSIS',
      'A marca-alvo do ranking diverge do input da análise.',
    );
  }
  if (
    analysis.selectedCandidates.length !==
    analysis.enrichedCandidates.length
  ) {
    throw new TechnicalInterpretationError(
      'INCONSISTENT_CANDIDATES',
      'As quantidades de candidatos selecionados e enriquecidos divergem.',
    );
  }
};

const validateCandidate = (
  analysis: TrademarkAnalysis,
  index: number,
) => {
  const selected = analysis.selectedCandidates[index];
  const enriched = analysis.enrichedCandidates[index];
  if (
    !selected?.rankedResult?.result ||
    !enriched?.rankedResult?.result ||
    !enriched.detail ||
    !enriched.matchedOrigin
  ) {
    throw new TechnicalInterpretationError(
      'INCONSISTENT_CANDIDATES',
      `O candidato ${index + 1} não possui seleção e enriquecimento correspondentes.`,
    );
  }

  const ranked = analysis.ranking.results[selected.rank - 1];
  const processNumber = selected.rankedResult.result.processNumber;
  const origins = selected.rankedResult.result.origins;
  if (
    typeof processNumber !== 'string' ||
    !processNumber ||
    selected.rank !== index + 1 ||
    enriched.rank !== selected.rank ||
    !ranked ||
    ranked.result.processNumber !== processNumber ||
    ranked.score !== selected.rankedResult.score ||
    enriched.rankedResult.result.processNumber !== processNumber ||
    enriched.rankedResult.score !== selected.rankedResult.score ||
    enriched.detail.processNumber !== processNumber ||
    !Array.isArray(origins) ||
    !origins.some(
      (origin) =>
        originIdentity(origin) === originIdentity(enriched.matchedOrigin),
    ) ||
    !Array.isArray(enriched.detail.classes) ||
    !Array.isArray(enriched.detail.publications) ||
    !Array.isArray(enriched.detail.petitions) ||
    !Number.isFinite(selected.rankedResult.score)
  ) {
    throw new TechnicalInterpretationError(
      'INCONSISTENT_CANDIDATES',
      `O candidato ${index + 1} viola a identidade entre ranking, seleção e detalhe.`,
    );
  }

  return { selected, enriched };
};

const summarizeCandidate = (
  enriched: EnrichedTrademarkCandidate,
): TrademarkTechnicalCandidateSummary => {
  const { detail, rankedResult } = enriched;
  const origins = rankedResult.result.origins.map((origin) => ({ ...origin }));
  const originModes = new Set(origins.map(({ mode }) => mode));

  return {
    rank: enriched.rank,
    facts: {
      processNumber: detail.processNumber,
      mark: detail.mark,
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
      classes: detail.classes.map(cloneClass),
      publications: detail.publications.map(clonePublication),
      petitions: detail.petitions.map(clonePetition),
    },
    nominativeSimilarity: {
      candidateMark: rankedResult.result.mark,
      similarityScore: rankedResult.score,
      similarityMetrics: rankedResult.metrics,
    },
    provenance: {
      origins,
      appearedInExactSearch: originModes.has('exact'),
      appearedInRadicalSearch: originModes.has('radical'),
      appearedInCandidateCoreSearch: origins.some(
        ({ reason }) => reason === 'candidate-core',
      ),
    },
    derivedSignals: {
      classCount: detail.classes.length,
      hasMultipleClasses: detail.classes.length > 1,
      publicationsCount: detail.publications.length,
      petitionsCount: detail.petitions.length,
    },
    sourceDetail: detail,
  };
};

export const interpretTrademarkAnalysis = (
  analysis: TrademarkAnalysis,
): TrademarkTechnicalInterpretation => {
  validateAnalysisShape(analysis);

  const candidateSummaries = analysis.enrichedCandidates.map((_, index) => {
    const { enriched } = validateCandidate(analysis, index);
    return summarizeCandidate(enriched);
  });
  const scores = candidateSummaries.map(
    ({ nominativeSimilarity }) => nominativeSimilarity.similarityScore,
  );
  const totalScore = scores.reduce((sum, score) => sum + score, 0);

  return {
    targetMark: analysis.input.mark,
    normalizedTargetMark: analysis.ranking.normalizedTargetMark,
    searchSummary: {
      plannedQueries: analysis.statistics.plannedQueries,
      totalOccurrences: analysis.statistics.totalOccurrences,
      uniqueResults: analysis.statistics.uniqueResults,
      rankedResults: analysis.statistics.rankedResults,
      selectedCandidates: analysis.statistics.selectedCandidates,
      enrichedCandidates: analysis.statistics.enrichedCandidates,
    },
    candidateSummaries,
    technicalStatistics: {
      candidateCount: candidateSummaries.length,
      exactMatchCount: candidateSummaries.filter(
        ({ nominativeSimilarity }) =>
          nominativeSimilarity.similarityMetrics.exactMatch,
      ).length,
      normalizedExactMatchCount: candidateSummaries.filter(
        ({ nominativeSimilarity }) =>
          nominativeSimilarity.similarityMetrics.normalizedExactMatch,
      ).length,
      averageSimilarityScore:
        scores.length === 0 ? 0 : totalScore / scores.length,
      highestSimilarityScore: scores.length === 0 ? 0 : Math.max(...scores),
      totalClassCount: candidateSummaries.reduce(
        (total, { derivedSignals }) =>
          total + derivedSignals.classCount,
        0,
      ),
      candidatesWithMultipleClasses: candidateSummaries.filter(
        ({ derivedSignals }) => derivedSignals.hasMultipleClasses,
      ).length,
    },
  };
};
