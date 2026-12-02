export type AnalysisOutputValidationErrorCode =
  | 'INVALID_OUTPUT'
  | 'UNSUPPORTED_OUTPUT_SCHEMA_VERSION'
  | 'INVALID_SUBJECT'
  | 'INVALID_CANDIDATE'
  | 'UNKNOWN_PROCESS_NUMBER'
  | 'DUPLICATE_CANDIDATE'
  | 'INVALID_ATTENTION_LEVEL'
  | 'INVALID_DIMENSION'
  | 'INVALID_FACTUAL_BASIS'
  | 'INVALID_INFERENCE'
  | 'INVALID_EVIDENCE_REFERENCE'
  | 'UNKNOWN_EVIDENCE_PROCESS'
  | 'INVALID_EVIDENCE_FIELD'
  | 'INVALID_OVERALL_ATTENTION'
  | 'INVALID_STRING_COLLECTION'
  | 'INVALID_LIMITATIONS';

export interface AnalysisOutputValidationIssue {
  code: AnalysisOutputValidationErrorCode;
  path: string;
  message: string;
  expected?: string;
  received?: string;
}

export interface TrademarkAnalysisOutputValidationPolicy {
  candidateCoverage: 'subset';
  evidenceScope: 'same-candidate';
  unknownFields: 'reject';
  autoRepair: false;
}
