import type {
  BuildTrademarkAnalysisContextInput,
  TrademarkAnalysisContext,
} from '../analysis-context/analysis-context.types.js';
import type {
  TrademarkAnalysisPrompt,
  TrademarkPreliminaryAnalysisOutput,
} from '../analysis-prompt/analysis-prompt.types.js';
import type { TrademarkAnalysisProvider } from '../analysis-provider/analysis-provider.types.js';
import type { TrademarkAnalysisEvidenceBundle } from '../evidence/evidence.types.js';
import type {
  AnalyzeTrademarkInput,
  TrademarkAnalysis,
  TrademarkAnalysisDependencies,
} from '../trademark-analysis/trademark-analysis.types.js';
import type { TrademarkTechnicalInterpretation } from '../technical-interpretation/technical-interpretation.types.js';

export interface AnalyzeTrademarkApplicationInput {
  mark: string;
  businessDescription?: string;
  enrichmentLimit?: number;
}

export interface TrademarkApplicationOperations {
  analyzeTrademark(
    input: AnalyzeTrademarkInput,
    dependencies: TrademarkAnalysisDependencies,
  ): Promise<TrademarkAnalysis>;
  buildEvidenceBundle(
    analysis: TrademarkAnalysis,
  ): TrademarkAnalysisEvidenceBundle;
  interpretTrademarkAnalysis(
    analysis: TrademarkAnalysis,
  ): TrademarkTechnicalInterpretation;
  buildTrademarkAnalysisContext(
    interpretation: TrademarkTechnicalInterpretation,
    input: BuildTrademarkAnalysisContextInput,
  ): TrademarkAnalysisContext;
  buildTrademarkAnalysisPrompt(
    context: TrademarkAnalysisContext,
  ): TrademarkAnalysisPrompt;
  executeTrademarkAnalysisProvider(
    provider: TrademarkAnalysisProvider,
    prompt: TrademarkAnalysisPrompt,
  ): Promise<TrademarkPreliminaryAnalysisOutput>;
}

export interface AnalyzeTrademarkApplicationDependencies {
  analysis: TrademarkAnalysisDependencies;
  provider: TrademarkAnalysisProvider;
  operations?: Partial<TrademarkApplicationOperations>;
}

export interface TrademarkApplicationSubject {
  mark: string;
  normalizedMark: string;
  businessDescription?: string;
}

export interface TrademarkApplicationClassSummary {
  code: string;
  system: 'national' | 'nice';
  edition?: string;
  status?: string;
  specifications: string[];
  totalSpecifications: number;
  specificationsTruncated: boolean;
}

export interface TrademarkApplicationCollectionSummary {
  included: number;
  total: number;
  truncated: boolean;
}

export interface TrademarkApplicationCandidateSummary {
  rank: number;
  processNumber: string;
  mark: string;
  status: string;
  presentation: string;
  nature: string;
  holder: string;
  filingDate: string;
  similarity: {
    scoreType: 'computational-nominative-similarity';
    score: number;
    exactMatch: boolean;
    normalizedExactMatch: boolean;
  };
  classes: TrademarkApplicationClassSummary[];
  publications: TrademarkApplicationCollectionSummary;
  petitions: TrademarkApplicationCollectionSummary;
  dataTruncated: boolean;
}

export interface TrademarkApplicationExecutionStatistics {
  plannedQueries: number;
  totalOccurrences: number;
  totalUniqueResults: number;
  rankedResults: number;
  selectedCandidates: number;
  enrichedCandidates: number;
  contextCandidates: number;
  estimatedMaximumRelocationSearches: number;
  estimatedDetailRequests: number;
}

export interface TrademarkApplicationSummary {
  mark: string;
  normalizedMark: string;
  totalUniqueResults: number;
  selectedCandidates: number;
  enrichedCandidates: number;
  analyzedCandidates: number;
  contextTruncated: boolean;
  outputSchemaVersion: TrademarkPreliminaryAnalysisOutput['outputSchemaVersion'];
}

export interface TrademarkApplicationResult {
  subject: TrademarkApplicationSubject;
  evidence: TrademarkAnalysisEvidenceBundle;
  preliminaryAnalysis: TrademarkPreliminaryAnalysisOutput;
  candidates: TrademarkApplicationCandidateSummary[];
  executionStatistics: TrademarkApplicationExecutionStatistics;
  summary: TrademarkApplicationSummary;
  warnings: string[];
}
