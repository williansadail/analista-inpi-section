import type { TrademarkSearchMode } from '../inpi/types/trademark-search.types.js';
import type { SearchQueryReason } from '../search-strategy/trademark-search-plan.types.js';

export const TRADEMARK_EVIDENCE_SCHEMA_VERSION = '1.0' as const;
export const TRADEMARK_EVIDENCE_SOURCE = 'INPI BuscaWeb' as const;

export interface TrademarkEvidenceMetadata {
  evidenceSchemaVersion: typeof TRADEMARK_EVIDENCE_SCHEMA_VERSION;
  collectedAt: string;
  source: typeof TRADEMARK_EVIDENCE_SOURCE;
  mark: string;
  normalizedMark: string;
}

export interface TrademarkEvidenceProvenance {
  source: typeof TRADEMARK_EVIDENCE_SOURCE;
  searchTerm: string;
  searchMode: TrademarkSearchMode;
  reason: SearchQueryReason;
  processNumber: string;
  collectedAt: string;
}

export interface TrademarkPlannedSearchEvidence {
  term: string;
  mode: TrademarkSearchMode;
  reason: SearchQueryReason;
}

export interface TrademarkSearchResultEvidence {
  processNumber: string;
  mark: string;
  status: string;
  holder: string;
  class: string;
  priority?: string;
  provenance: TrademarkEvidenceProvenance[];
}

export interface TrademarkExecutedSearchEvidence {
  term: string;
  mode: TrademarkSearchMode;
  reason: SearchQueryReason;
  totalOccurrences: number;
  totalPages: number;
  results: TrademarkSearchResultEvidence[];
}

export interface TrademarkEvidenceClass {
  code: string;
  system: 'national' | 'nice';
  edition?: string;
  status?: string;
  specifications: string[];
}

export interface TrademarkEvidencePublication {
  rpi: string;
  date: string;
  complement: string;
  dispatchCode?: string;
  dispatchDescription?: string;
}

export interface TrademarkEvidencePetition {
  protocolNumber: string;
  date: string;
  service: string;
  /** Texto publico exibido pelo INPI para a parte da peticao. */
  petitionParty: string;
}

export interface TrademarkDetailedProcessEvidence {
  processNumber: string;
  mark: string;
  status: string;
  presentation: string;
  nature: string;
  holder: string;
  filingDate: string;
  concessionDate?: string;
  validityDate?: string;
  representative?: string;
  classes: TrademarkEvidenceClass[];
  specifications: string[];
  publications: TrademarkEvidencePublication[];
  petitions: TrademarkEvidencePetition[];
  provenance: TrademarkEvidenceProvenance[];
}

export interface TrademarkEvidenceExecutionStatistics {
  plannedSearches: number;
  executedSearches: number;
  totalOccurrences: number;
  uniqueProcesses: number;
  detailedProcesses: number;
  undetailedProcesses: number;
}

export interface TrademarkAnalysisEvidenceBundle {
  metadata: TrademarkEvidenceMetadata;
  searchPlan: TrademarkPlannedSearchEvidence[];
  executedSearches: TrademarkExecutedSearchEvidence[];
  uniqueResults: TrademarkSearchResultEvidence[];
  detailedProcesses: TrademarkDetailedProcessEvidence[];
  statistics: TrademarkEvidenceExecutionStatistics;
}

export interface BuildTrademarkAnalysisEvidenceOptions {
  collectedAt?: string;
}
