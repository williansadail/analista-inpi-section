const ATTENTION_LEVELS = [
  'low',
  'moderate',
  'high',
  'indeterminate',
] as const;

const FINDING_LEVELS = [
  'supporting',
  'attention',
  'neutral',
  'indeterminate',
] as const;

const EVIDENCE_FIELDS = [
  'mark',
  'status',
  'presentation',
  'nature',
  'holder',
  'filingDate',
  'concessionDate',
  'validityDate',
  'representative',
  'nominativeSimilarity',
  'provenance',
  'classes',
  'classSpecifications',
  'publications',
  'petitions',
] as const;

const OPTIONAL_ASSESSMENT_FIELDS = [
  'nominativeAssessment',
  'phoneticAssessment',
  'conceptualAssessment',
  'goodsServicesAssessment',
  'proceduralObservations',
] as const;

type OptionalAssessmentField = (typeof OPTIONAL_ASSESSMENT_FIELDS)[number];

const OPTIONAL_ASSESSMENT_COMBINATIONS: readonly (readonly OptionalAssessmentField[])[] = [
  [],
  ['nominativeAssessment'],
  ['phoneticAssessment'],
  ['conceptualAssessment'],
  ['goodsServicesAssessment'],
  ['proceduralObservations'],
  ['nominativeAssessment', 'phoneticAssessment'],
  ['nominativeAssessment', 'conceptualAssessment'],
  ['nominativeAssessment', 'goodsServicesAssessment'],
  ['nominativeAssessment', 'proceduralObservations'],
  ['phoneticAssessment', 'conceptualAssessment'],
  ['phoneticAssessment', 'goodsServicesAssessment'],
  ['phoneticAssessment', 'proceduralObservations'],
  ['conceptualAssessment', 'goodsServicesAssessment'],
  ['conceptualAssessment', 'proceduralObservations'],
  ['goodsServicesAssessment', 'proceduralObservations'],
  ['nominativeAssessment', 'phoneticAssessment', 'conceptualAssessment'],
  ['nominativeAssessment', 'phoneticAssessment', 'goodsServicesAssessment'],
  ['nominativeAssessment', 'phoneticAssessment', 'proceduralObservations'],
  ['nominativeAssessment', 'conceptualAssessment', 'goodsServicesAssessment'],
  ['nominativeAssessment', 'conceptualAssessment', 'proceduralObservations'],
  ['nominativeAssessment', 'goodsServicesAssessment', 'proceduralObservations'],
  ['phoneticAssessment', 'conceptualAssessment', 'goodsServicesAssessment'],
  ['phoneticAssessment', 'conceptualAssessment', 'proceduralObservations'],
  ['phoneticAssessment', 'goodsServicesAssessment', 'proceduralObservations'],
  ['conceptualAssessment', 'goodsServicesAssessment', 'proceduralObservations'],
  [
    'nominativeAssessment',
    'phoneticAssessment',
    'conceptualAssessment',
    'goodsServicesAssessment',
  ],
  [
    'nominativeAssessment',
    'phoneticAssessment',
    'conceptualAssessment',
    'proceduralObservations',
  ],
  [
    'nominativeAssessment',
    'phoneticAssessment',
    'goodsServicesAssessment',
    'proceduralObservations',
  ],
  [
    'nominativeAssessment',
    'conceptualAssessment',
    'goodsServicesAssessment',
    'proceduralObservations',
  ],
  [
    'phoneticAssessment',
    'conceptualAssessment',
    'goodsServicesAssessment',
    'proceduralObservations',
  ],
  [...OPTIONAL_ASSESSMENT_FIELDS],
];

const nonEmptyStringSchema = { type: 'string', minLength: 1 } as const;
const stringArraySchema = {
  type: 'array',
  items: nonEmptyStringSchema,
} as const;

const candidateBaseProperties = {
  rank: { type: 'integer', minimum: 1 },
  processNumber: nonEmptyStringSchema,
  mark: nonEmptyStringSchema,
  attentionLevel: { type: 'string', enum: [...ATTENTION_LEVELS] },
  rationale: nonEmptyStringSchema,
  evidenceReferences: {
    type: 'array',
    items: { $ref: '#/$defs/evidenceReference' },
  },
} as const;

const candidateBaseRequired = [
  'rank',
  'processNumber',
  'mark',
  'attentionLevel',
  'rationale',
  'evidenceReferences',
] as const;

const createCandidateVariant = (
  optionalFields: readonly OptionalAssessmentField[],
): Record<string, unknown> => ({
  type: 'object',
  properties: {
    ...candidateBaseProperties,
    ...Object.fromEntries(
      optionalFields.map((field) => [
        field,
        { $ref: '#/$defs/assessmentDimension' },
      ]),
    ),
  },
  required: [...candidateBaseRequired, ...optionalFields],
  additionalProperties: false,
});

const candidateVariants = OPTIONAL_ASSESSMENT_COMBINATIONS.map(
  createCandidateVariant,
);

export const trademarkPreliminaryAnalysisOutputJsonSchemaV1: Record<
  string,
  unknown
> = {
  type: 'object',
  properties: {
    outputSchemaVersion: { type: 'string', enum: ['1.0'] },
    subject: {
      anyOf: [
        { $ref: '#/$defs/subjectWithoutBusinessDescription' },
        { $ref: '#/$defs/subjectWithBusinessDescription' },
      ],
    },
    summary: nonEmptyStringSchema,
    candidates: {
      type: 'array',
      items: { anyOf: candidateVariants },
    },
    favorablePoints: stringArraySchema,
    attentionPoints: stringArraySchema,
    overallAttention: { $ref: '#/$defs/overallAttention' },
    limitations: stringArraySchema,
  },
  required: [
    'outputSchemaVersion',
    'subject',
    'summary',
    'candidates',
    'favorablePoints',
    'attentionPoints',
    'overallAttention',
    'limitations',
  ],
  additionalProperties: false,
  $defs: {
    subjectWithoutBusinessDescription: {
      type: 'object',
      properties: { mark: nonEmptyStringSchema },
      required: ['mark'],
      additionalProperties: false,
    },
    subjectWithBusinessDescription: {
      type: 'object',
      properties: {
        mark: nonEmptyStringSchema,
        businessDescription: nonEmptyStringSchema,
      },
      required: ['mark', 'businessDescription'],
      additionalProperties: false,
    },
    assessmentDimension: {
      type: 'object',
      properties: {
        level: { type: 'string', enum: [...FINDING_LEVELS] },
        factualBasis: stringArraySchema,
        conciseInference: nonEmptyStringSchema,
      },
      required: ['level', 'factualBasis', 'conciseInference'],
      additionalProperties: false,
    },
    evidenceReference: {
      type: 'object',
      properties: {
        processNumber: nonEmptyStringSchema,
        fields: {
          type: 'array',
          minItems: 1,
          items: { type: 'string', enum: [...EVIDENCE_FIELDS] },
        },
      },
      required: ['processNumber', 'fields'],
      additionalProperties: false,
    },
    overallAttention: {
      type: 'object',
      properties: {
        level: { type: 'string', enum: [...ATTENTION_LEVELS] },
        rationale: nonEmptyStringSchema,
        factualBasis: stringArraySchema,
      },
      required: ['level', 'rationale', 'factualBasis'],
      additionalProperties: false,
    },
  },
};

export const openAITrademarkAnalysisOutputFormat = {
  type: 'json_schema',
  name: 'trademark_preliminary_analysis_1_0',
  description:
    'Saída estruturada da pré-análise assistida de marca, schema 1.0.',
  strict: true,
  schema: trademarkPreliminaryAnalysisOutputJsonSchemaV1,
} as const;
