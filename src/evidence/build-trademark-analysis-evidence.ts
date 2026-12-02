import type { TrademarkProcessDetail } from '../inpi/types/trademark-process.types.js';
import type { TrademarkSearchResult } from '../inpi/types/trademark-search.types.js';
import type {
  ExecutedTrademarkResult,
  TrademarkResultOrigin,
} from '../search-execution/trademark-search-execution.types.js';
import type { TrademarkAnalysis } from '../trademark-analysis/trademark-analysis.types.js';
import { TrademarkEvidenceError } from './evidence.error.js';
import {
  TRADEMARK_EVIDENCE_SCHEMA_VERSION,
  TRADEMARK_EVIDENCE_SOURCE,
  type BuildTrademarkAnalysisEvidenceOptions,
  type TrademarkAnalysisEvidenceBundle,
  type TrademarkDetailedProcessEvidence,
  type TrademarkEvidenceProvenance,
  type TrademarkSearchResultEvidence,
} from './evidence.types.js';

const processNumberPattern = /^\d{9}$/u;

const validateCollectedAt = (collectedAt: string) => {
  if (
    typeof collectedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(collectedAt) ||
    Number.isNaN(Date.parse(collectedAt))
  ) {
    throw new TrademarkEvidenceError(
      'INVALID_COLLECTED_AT',
      'collectedAt deve ser um instante ISO 8601 UTC valido.',
    );
  }
};

const validateAnalysis = (analysis: TrademarkAnalysis) => {
  if (
    !analysis ||
    typeof analysis !== 'object' ||
    !analysis.plan ||
    !analysis.execution ||
    !Array.isArray(analysis.plan.queries) ||
    !Array.isArray(analysis.execution.queries) ||
    !Array.isArray(analysis.execution.uniqueResults) ||
    !Array.isArray(analysis.enrichedCandidates)
  ) {
    throw new TrademarkEvidenceError(
      'INVALID_ANALYSIS',
      'A analise informada nao possui a estrutura necessaria para evidencia.',
    );
  }
};

const provenanceIdentity = (origin: TrademarkResultOrigin) =>
  JSON.stringify([origin.term, origin.mode, origin.reason]);

const provenanceFor = (
  origin: TrademarkResultOrigin,
  processNumber: string,
  collectedAt: string,
): TrademarkEvidenceProvenance => ({
  source: TRADEMARK_EVIDENCE_SOURCE,
  searchTerm: origin.term,
  searchMode: origin.mode,
  reason: origin.reason,
  processNumber,
  collectedAt,
});

const uniqueProvenance = (
  origins: readonly TrademarkResultOrigin[],
  processNumber: string,
  collectedAt: string,
) => {
  const seen = new Set<string>();
  const provenance: TrademarkEvidenceProvenance[] = [];
  for (const origin of origins) {
    const identity = provenanceIdentity(origin);
    if (!seen.has(identity)) {
      seen.add(identity);
      provenance.push(provenanceFor(origin, processNumber, collectedAt));
    }
  }
  return provenance;
};

const mapSearchResult = (
  result: TrademarkSearchResult,
  origins: readonly TrademarkResultOrigin[],
  collectedAt: string,
): TrademarkSearchResultEvidence => ({
  processNumber: result.processNumber,
  mark: result.mark,
  status: result.status,
  holder: result.holder,
  class: result.class,
  ...(result.priority.trim().length > 0 ? { priority: result.priority } : {}),
  provenance: uniqueProvenance(origins, result.processNumber, collectedAt),
});

const mapDetail = (
  detail: TrademarkProcessDetail,
  result: ExecutedTrademarkResult,
  collectedAt: string,
): TrademarkDetailedProcessEvidence => ({
  processNumber: detail.processNumber,
  mark: detail.mark,
  status: detail.status,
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
  classes: detail.classes.map((item) => ({
    code: item.code,
    system: item.system,
    ...(item.edition !== undefined ? { edition: item.edition } : {}),
    ...(item.status !== undefined ? { status: item.status } : {}),
    specifications: [...item.specifications],
  })),
  specifications: detail.classes.flatMap((item) => item.specifications),
  publications: detail.publications.map((item) => ({
    rpi: item.rpi,
    date: item.date,
    complement: item.complement,
    ...(item.dispatchCode !== undefined
      ? { dispatchCode: item.dispatchCode }
      : {}),
    ...(item.dispatchDescription !== undefined
      ? { dispatchDescription: item.dispatchDescription }
      : {}),
  })),
  petitions: detail.petitions.map((item) => ({
    protocolNumber: item.protocolNumber,
    date: item.date,
    service: item.service,
    petitionParty: item.client,
  })),
  provenance: uniqueProvenance(
    result.origins,
    detail.processNumber,
    collectedAt,
  ),
});

export const buildTrademarkAnalysisEvidenceBundle = (
  analysis: TrademarkAnalysis,
  options: BuildTrademarkAnalysisEvidenceOptions = {},
): TrademarkAnalysisEvidenceBundle => {
  validateAnalysis(analysis);
  const collectedAt = options.collectedAt ?? new Date().toISOString();
  validateCollectedAt(collectedAt);

  const uniqueProcessNumbers = new Set<string>();
  for (const result of analysis.execution.uniqueResults) {
    if (
      !processNumberPattern.test(result.processNumber) ||
      uniqueProcessNumbers.has(result.processNumber)
    ) {
      throw new TrademarkEvidenceError(
        'DUPLICATE_PROCESS_NUMBER',
        `O conjunto consolidado contem processNumber invalido ou duplicado: ${result.processNumber}.`,
      );
    }
    uniqueProcessNumbers.add(result.processNumber);
  }

  const uniqueByProcess = new Map(
    analysis.execution.uniqueResults.map((result) => [
      result.processNumber,
      result,
    ]),
  );
  const detailedProcessNumbers = new Set<string>();
  const detailedProcesses = analysis.enrichedCandidates.map((candidate) => {
    const processNumber = candidate.detail.processNumber;
    const result = uniqueByProcess.get(processNumber);
    if (!result || detailedProcessNumbers.has(processNumber)) {
      throw new TrademarkEvidenceError(
        'DETAIL_WITHOUT_SEARCH_RESULT',
        `O detalhe ${processNumber} nao corresponde de forma unica a um resultado consolidado.`,
      );
    }
    detailedProcessNumbers.add(processNumber);
    return mapDetail(candidate.detail, result, collectedAt);
  });

  const searchPlan = analysis.plan.queries.map((query) => ({
    term: query.term,
    mode: query.mode,
    reason: query.reason,
  }));
  const executedSearches = analysis.execution.queries.map((execution) => {
    const origin: TrademarkResultOrigin = { ...execution.query };
    return {
      term: execution.query.term,
      mode: execution.query.mode,
      reason: execution.query.reason,
      totalOccurrences: execution.totalResults,
      totalPages: execution.totalPages,
      results: execution.results.map((result) =>
        mapSearchResult(result, [origin], collectedAt),
      ),
    };
  });
  const uniqueResults = analysis.execution.uniqueResults.map((result) =>
    mapSearchResult(result, result.origins, collectedAt),
  );

  return {
    metadata: {
      evidenceSchemaVersion: TRADEMARK_EVIDENCE_SCHEMA_VERSION,
      collectedAt,
      source: TRADEMARK_EVIDENCE_SOURCE,
      mark: analysis.plan.originalMark,
      normalizedMark: analysis.plan.normalizedMark,
    },
    searchPlan,
    executedSearches,
    uniqueResults,
    detailedProcesses,
    statistics: {
      plannedSearches: searchPlan.length,
      executedSearches: executedSearches.length,
      totalOccurrences: executedSearches.reduce(
        (total, search) => total + search.results.length,
        0,
      ),
      uniqueProcesses: uniqueResults.length,
      detailedProcesses: detailedProcesses.length,
      undetailedProcesses: uniqueResults.length - detailedProcesses.length,
    },
  };
};
