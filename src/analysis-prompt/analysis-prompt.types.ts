import type { TrademarkAnalysisContext } from '../analysis-context/analysis-context.types.js';

export type TrademarkPreliminaryAttentionLevel =
  | 'low'
  | 'moderate'
  | 'high'
  | 'indeterminate';

export type TrademarkAssessmentFindingLevel =
  | 'supporting'
  | 'attention'
  | 'neutral'
  | 'indeterminate';

export type TrademarkEvidenceField =
  | 'mark'
  | 'status'
  | 'presentation'
  | 'nature'
  | 'holder'
  | 'filingDate'
  | 'concessionDate'
  | 'validityDate'
  | 'representative'
  | 'nominativeSimilarity'
  | 'provenance'
  | 'classes'
  | 'classSpecifications'
  | 'publications'
  | 'petitions';

export interface TrademarkEvidenceReference {
  processNumber: string;
  fields: TrademarkEvidenceField[];
}

export interface TrademarkAssessmentDimension {
  level: TrademarkAssessmentFindingLevel;
  factualBasis: string[];
  conciseInference: string;
}

export interface TrademarkCandidateAssessment {
  rank: number;
  processNumber: string;
  mark: string;
  nominativeAssessment?: TrademarkAssessmentDimension;
  phoneticAssessment?: TrademarkAssessmentDimension;
  conceptualAssessment?: TrademarkAssessmentDimension;
  goodsServicesAssessment?: TrademarkAssessmentDimension;
  proceduralObservations?: TrademarkAssessmentDimension;
  attentionLevel: TrademarkPreliminaryAttentionLevel;
  rationale: string;
  evidenceReferences: TrademarkEvidenceReference[];
}

export interface TrademarkPreliminaryAnalysisOutput {
  outputSchemaVersion: '1.0';
  subject: {
    mark: string;
    businessDescription?: string;
  };
  summary: string;
  candidates: TrademarkCandidateAssessment[];
  favorablePoints: string[];
  attentionPoints: string[];
  overallAttention: {
    level: TrademarkPreliminaryAttentionLevel;
    rationale: string;
    factualBasis: string[];
  };
  limitations: string[];
}

export interface TrademarkAnalysisOutputContract {
  outputSchemaVersion: '1.0';
  format: 'json-object';
  rootRequiredFields: string[];
  subjectRequiredFields: string[];
  subjectOptionalFields: string[];
  candidateRequiredFields: string[];
  optionalCandidateAssessmentFields: string[];
  assessmentDimensionRequiredFields: string[];
  overallAttentionRequiredFields: string[];
  allowedAttentionLevels: TrademarkPreliminaryAttentionLevel[];
  allowedFindingLevels: TrademarkAssessmentFindingLevel[];
  evidenceReference: {
    requiredFields: string[];
    allowedFields: TrademarkEvidenceField[];
  };
  rules: string[];
}

export interface TrademarkAnalysisPrompt {
  promptVersion: '1.0';
  contextSchemaVersion: TrademarkAnalysisContext['schemaVersion'];
  systemInstruction: string;
  taskInstruction: string;
  context: TrademarkAnalysisContext;
  outputContract: TrademarkAnalysisOutputContract;
}
