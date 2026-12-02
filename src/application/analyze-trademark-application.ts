import { buildTrademarkAnalysisContext } from '../analysis-context/build-analysis-context.js';
import type {
  TrademarkAnalysisContext,
  TrademarkAnalysisContextCandidate,
  TrademarkAnalysisContextLimits,
} from '../analysis-context/analysis-context.types.js';
import { buildTrademarkAnalysisPrompt } from '../analysis-prompt/build-analysis-prompt.js';
import { executeTrademarkAnalysisProvider } from '../analysis-provider/execute-analysis-provider.js';
import { buildTrademarkAnalysisEvidenceBundle } from '../evidence/build-trademark-analysis-evidence.js';
import { interpretTrademarkAnalysis } from '../technical-interpretation/interpret-trademark-analysis.js';
import { analyzeTrademark } from '../trademark-analysis/analyze-trademark.js';
import { TrademarkApplicationError } from './application.error.js';
import type {
  AnalyzeTrademarkApplicationDependencies,
  AnalyzeTrademarkApplicationInput,
  TrademarkApplicationCandidateSummary,
  TrademarkApplicationOperations,
  TrademarkApplicationResult,
} from './application.types.js';

export const DEFAULT_ENRICHMENT_LIMIT = 1;
export const MAX_ENRICHMENT_LIMIT = 3;
export const DEFAULT_MAX_SPECIFICATIONS_PER_CLASS = 3;
export const DEFAULT_MAX_PUBLICATIONS_PER_CANDIDATE = 3;
export const DEFAULT_MAX_PETITIONS_PER_CANDIDATE = 3;

const defaultOperations: TrademarkApplicationOperations = {
  analyzeTrademark,
  buildEvidenceBundle: buildTrademarkAnalysisEvidenceBundle,
  interpretTrademarkAnalysis,
  buildTrademarkAnalysisContext,
  buildTrademarkAnalysisPrompt,
  executeTrademarkAnalysisProvider,
};

const normalizeInput = (
  input: AnalyzeTrademarkApplicationInput,
): Required<Pick<AnalyzeTrademarkApplicationInput, 'mark' | 'enrichmentLimit'>> &
  Pick<AnalyzeTrademarkApplicationInput, 'businessDescription'> => {
  if (
    !input ||
    typeof input !== 'object' ||
    typeof input.mark !== 'string' ||
    input.mark.trim().length === 0
  ) {
    throw new TrademarkApplicationError(
      'INVALID_MARK',
      'A marca deve ser uma string não vazia.',
    );
  }

  if (
    input.businessDescription !== undefined &&
    typeof input.businessDescription !== 'string'
  ) {
    throw new TrademarkApplicationError(
      'INVALID_BUSINESS_DESCRIPTION',
      'A descrição empresarial deve ser uma string.',
    );
  }

  const enrichmentLimit =
    input.enrichmentLimit ?? DEFAULT_ENRICHMENT_LIMIT;
  if (
    !Number.isInteger(enrichmentLimit) ||
    enrichmentLimit <= 0 ||
    enrichmentLimit > MAX_ENRICHMENT_LIMIT
  ) {
    throw new TrademarkApplicationError(
      'INVALID_ENRICHMENT_LIMIT',
      `O limite de enriquecimento deve ser um inteiro entre 1 e ${MAX_ENRICHMENT_LIMIT}.`,
    );
  }

  const businessDescription = input.businessDescription?.trim();
  return {
    mark: input.mark.trim(),
    enrichmentLimit,
    ...(businessDescription ? { businessDescription } : {}),
  };
};

const validateDependencies = (
  dependencies: AnalyzeTrademarkApplicationDependencies,
) => {
  if (
    !dependencies ||
    typeof dependencies !== 'object' ||
    !dependencies.analysis ||
    typeof dependencies.analysis !== 'object' ||
    typeof dependencies.analysis.createSearchClient !== 'function' ||
    typeof dependencies.analysis.createEnrichmentClient !== 'function' ||
    !dependencies.provider ||
    typeof dependencies.provider.generate !== 'function'
  ) {
    throw new TrademarkApplicationError(
      'INVALID_DEPENDENCIES',
      'As dependências da análise e o provider são obrigatórios.',
    );
  }
};

const contextLimits = (enrichmentLimit: number): TrademarkAnalysisContextLimits => ({
  maxCandidates: enrichmentLimit,
  maxSpecificationsPerClass: DEFAULT_MAX_SPECIFICATIONS_PER_CLASS,
  maxPublicationsPerCandidate: DEFAULT_MAX_PUBLICATIONS_PER_CANDIDATE,
  maxPetitionsPerCandidate: DEFAULT_MAX_PETITIONS_PER_CANDIDATE,
});

const collectionSummary = (collection: {
  included: number;
  total: number;
  truncated: boolean;
}) => ({
  included: collection.included,
  total: collection.total,
  truncated: collection.truncated,
});

const candidateIsTruncated = (
  candidate: TrademarkAnalysisContextCandidate,
) =>
  candidate.publications.truncated ||
  candidate.petitions.truncated ||
  candidate.classes.some(({ specifications }) => specifications.truncated);

const contextIsTruncated = (context: TrademarkAnalysisContext) =>
  context.candidates.truncated ||
  context.candidates.items.some(candidateIsTruncated);

const mapCandidate = (
  candidate: TrademarkAnalysisContextCandidate,
): TrademarkApplicationCandidateSummary => ({
  rank: candidate.rank,
  processNumber: candidate.processNumber,
  mark: candidate.mark,
  status: candidate.status,
  presentation: candidate.presentation,
  nature: candidate.nature,
  holder: candidate.holder,
  filingDate: candidate.filingDate,
  similarity: {
    scoreType: candidate.nominativeSimilarity.scoreType,
    score: candidate.nominativeSimilarity.score,
    exactMatch: candidate.nominativeSimilarity.exactMatch,
    normalizedExactMatch:
      candidate.nominativeSimilarity.normalizedExactMatch,
  },
  classes: candidate.classes.map((item) => ({
    code: item.code,
    system: item.system,
    ...(item.edition !== undefined ? { edition: item.edition } : {}),
    ...(item.status !== undefined ? { status: item.status } : {}),
    specifications: [...item.specifications.items],
    totalSpecifications: item.specifications.total,
    specificationsTruncated: item.specifications.truncated,
  })),
  publications: collectionSummary(candidate.publications),
  petitions: collectionSummary(candidate.petitions),
  dataTruncated: candidateIsTruncated(candidate),
});

const buildWarnings = (
  totalUniqueResults: number,
  context: TrademarkAnalysisContext,
  analyzedCandidates: number,
): string[] => {
  const warnings: string[] = [];
  if (totalUniqueResults === 0) {
    warnings.push(
      'Nenhum resultado foi encontrado; isso não garante registrabilidade.',
    );
  }
  if (contextIsTruncated(context)) {
    warnings.push(
      'O contexto foi limitado pelos tetos da aplicação; coleções truncadas não representam o conteúdo completo.',
    );
  }
  if (analyzedCandidates < context.candidates.included) {
    warnings.push(
      'A análise preliminar não avaliou todos os candidatos presentes no contexto.',
    );
  }
  return warnings;
};

export const analyzeTrademarkApplication = async (
  input: AnalyzeTrademarkApplicationInput,
  dependencies: AnalyzeTrademarkApplicationDependencies,
): Promise<TrademarkApplicationResult> => {
  const normalizedInput = normalizeInput(input);
  validateDependencies(dependencies);

  const operations: TrademarkApplicationOperations = {
    ...defaultOperations,
    ...dependencies.operations,
  };
  const analysis = await operations.analyzeTrademark(
    {
      mark: normalizedInput.mark,
      enrichmentLimit: normalizedInput.enrichmentLimit,
    },
    dependencies.analysis,
  );
  const evidence = operations.buildEvidenceBundle(analysis);
  const interpretation = operations.interpretTrademarkAnalysis(analysis);
  const context = operations.buildTrademarkAnalysisContext(interpretation, {
    ...(normalizedInput.businessDescription !== undefined
      ? { businessDescription: normalizedInput.businessDescription }
      : {}),
    limits: contextLimits(normalizedInput.enrichmentLimit),
  });
  const prompt = operations.buildTrademarkAnalysisPrompt(context);
  const preliminaryAnalysis =
    await operations.executeTrademarkAnalysisProvider(
      dependencies.provider,
      prompt,
    );
  const truncated = contextIsTruncated(context);
  const candidates = context.candidates.items.map(mapCandidate);

  return {
    subject: {
      mark: context.subject.mark,
      normalizedMark: context.subject.normalizedMark,
      ...(context.subject.businessDescription !== undefined
        ? { businessDescription: context.subject.businessDescription }
        : {}),
    },
    evidence,
    preliminaryAnalysis,
    candidates,
    executionStatistics: {
      plannedQueries: analysis.statistics.plannedQueries,
      totalOccurrences: analysis.statistics.totalOccurrences,
      totalUniqueResults: analysis.statistics.uniqueResults,
      rankedResults: analysis.statistics.rankedResults,
      selectedCandidates: analysis.statistics.selectedCandidates,
      enrichedCandidates: analysis.statistics.enrichedCandidates,
      contextCandidates: context.candidates.included,
      estimatedMaximumRelocationSearches:
        analysis.logicalBudget.estimatedMaximumRelocationSearches,
      estimatedDetailRequests:
        analysis.logicalBudget.estimatedDetailRequests,
    },
    summary: {
      mark: context.subject.mark,
      normalizedMark: context.subject.normalizedMark,
      totalUniqueResults: analysis.statistics.uniqueResults,
      selectedCandidates: analysis.statistics.selectedCandidates,
      enrichedCandidates: analysis.statistics.enrichedCandidates,
      analyzedCandidates: preliminaryAnalysis.candidates.length,
      contextTruncated: truncated,
      outputSchemaVersion: preliminaryAnalysis.outputSchemaVersion,
    },
    warnings: buildWarnings(
      analysis.statistics.uniqueResults,
      context,
      preliminaryAnalysis.candidates.length,
    ),
  };
};
