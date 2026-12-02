import type {
  TrademarkClass,
  TrademarkPetition,
  TrademarkProcessDetail,
  TrademarkPublication,
} from '../inpi/types/trademark-process.types.js';
import type { TrademarkResultOrigin } from '../search-execution/trademark-search-execution.types.js';
import type { TrademarkSimilarityMetrics } from '../similarity-ranking/similarity-ranking.types.js';

export interface TrademarkTechnicalSearchSummary {
  plannedQueries: number;
  totalOccurrences: number;
  uniqueResults: number;
  rankedResults: number;
  selectedCandidates: number;
  enrichedCandidates: number;
}

export type TrademarkTechnicalClass = TrademarkClass;

export interface TrademarkCandidateFacts {
  processNumber: string;
  mark: string;
  statusRaw: string;
  presentation: string;
  nature: string;
  holder: string;
  filingDate: string;
  concessionDate?: string;
  validityDate?: string;
  representative?: string;
  classes: TrademarkTechnicalClass[];
  publications: TrademarkPublication[];
  petitions: TrademarkPetition[];
}

export interface TrademarkCandidateNominativeSimilarity {
  candidateMark: string;
  similarityScore: number;
  similarityMetrics: TrademarkSimilarityMetrics;
}

export interface TrademarkCandidateProvenance {
  origins: TrademarkResultOrigin[];
  appearedInExactSearch: boolean;
  appearedInRadicalSearch: boolean;
  appearedInCandidateCoreSearch: boolean;
}

export interface TrademarkCandidateDerivedSignals {
  classCount: number;
  hasMultipleClasses: boolean;
  publicationsCount: number;
  petitionsCount: number;
}

export interface TrademarkTechnicalCandidateSummary {
  rank: number;
  facts: TrademarkCandidateFacts;
  nominativeSimilarity: TrademarkCandidateNominativeSimilarity;
  provenance: TrademarkCandidateProvenance;
  derivedSignals: TrademarkCandidateDerivedSignals;
  sourceDetail: TrademarkProcessDetail;
}

export interface TrademarkTechnicalStatistics {
  candidateCount: number;
  exactMatchCount: number;
  normalizedExactMatchCount: number;
  averageSimilarityScore: number;
  highestSimilarityScore: number;
  totalClassCount: number;
  candidatesWithMultipleClasses: number;
}

export interface TrademarkTechnicalInterpretation {
  targetMark: string;
  normalizedTargetMark: string;
  searchSummary: TrademarkTechnicalSearchSummary;
  candidateSummaries: TrademarkTechnicalCandidateSummary[];
  technicalStatistics: TrademarkTechnicalStatistics;
}
