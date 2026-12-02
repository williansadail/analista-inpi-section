import type { TrademarkSimilarityMetrics } from '../similarity-ranking/similarity-ranking.types.js';

export interface TrademarkAnalysisContextLimits {
  maxCandidates: number;
  maxSpecificationsPerClass: number;
  maxPublicationsPerCandidate: number;
  maxPetitionsPerCandidate: number;
}

export interface BuildTrademarkAnalysisContextInput {
  businessDescription?: string;
  limits: TrademarkAnalysisContextLimits;
}

export interface AnalysisContextCollection<T> {
  items: T[];
  included: number;
  total: number;
  truncated: boolean;
}

export interface TrademarkAnalysisContextSubject {
  mark: string;
  normalizedMark: string;
  businessDescription?: string;
}

export interface TrademarkAnalysisContextSearch {
  plannedQueries: number;
  occurrences: number;
  uniqueResults: number;
  candidatesAnalyzed: number;
}

export interface TrademarkAnalysisContextSimilarity {
  scoreType: 'computational-nominative-similarity';
  score: number;
  exactMatch: boolean;
  normalizedExactMatch: boolean;
  metrics: Omit<
    TrademarkSimilarityMetrics,
    'exactMatch' | 'normalizedExactMatch'
  >;
}

export interface TrademarkAnalysisContextProvenanceOrigin {
  term: string;
  mode: 'exact' | 'radical';
  reason: 'full-mark-exact' | 'full-mark-radical' | 'candidate-core';
}

export interface TrademarkAnalysisContextProvenance {
  appearedInExactSearch: boolean;
  appearedInRadicalSearch: boolean;
  appearedInCandidateCoreSearch: boolean;
  origins: TrademarkAnalysisContextProvenanceOrigin[];
}

export interface TrademarkAnalysisContextClass {
  code: string;
  system: 'national' | 'nice';
  edition?: string;
  status?: string;
  specifications: AnalysisContextCollection<string>;
}

export interface TrademarkAnalysisContextPublication {
  rpi: string;
  publicationDate: string;
  dispatchCode?: string;
  dispatchDescription?: string;
  complement: string;
}

export interface TrademarkAnalysisContextPetition {
  protocolNumber: string;
  date: string;
  service: string;
  client: string;
}

export interface TrademarkAnalysisContextCandidate {
  rank: number;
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
  nominativeSimilarity: TrademarkAnalysisContextSimilarity;
  provenance: TrademarkAnalysisContextProvenance;
  classes: TrademarkAnalysisContextClass[];
  publications: AnalysisContextCollection<TrademarkAnalysisContextPublication>;
  petitions: AnalysisContextCollection<TrademarkAnalysisContextPetition>;
}

export interface TrademarkAnalysisContext {
  schemaVersion: '1.0';
  subject: TrademarkAnalysisContextSubject;
  search: TrademarkAnalysisContextSearch;
  candidates: AnalysisContextCollection<TrademarkAnalysisContextCandidate>;
}
