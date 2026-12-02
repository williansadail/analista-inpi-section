import type {
  TrademarkAnalysisPrompt,
  TrademarkAssessmentDimension,
  TrademarkAssessmentFindingLevel,
  TrademarkCandidateAssessment,
  TrademarkEvidenceField,
  TrademarkEvidenceReference,
  TrademarkPreliminaryAnalysisOutput,
  TrademarkPreliminaryAttentionLevel,
} from '../analysis-prompt/analysis-prompt.types.js';
import { AnalysisOutputValidationError } from './analysis-output.error.js';
import type {
  AnalysisOutputValidationErrorCode,
  TrademarkAnalysisOutputValidationPolicy,
} from './analysis-output.types.js';

type ContextCandidate =
  TrademarkAnalysisPrompt['context']['candidates']['items'][number];

const SUPPORTED_OUTPUT_SCHEMA_VERSION = '1.0' as const;
const KNOWN_EVIDENCE_FIELDS = [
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
] as const satisfies readonly TrademarkEvidenceField[];

export const trademarkAnalysisOutputValidationPolicy: TrademarkAnalysisOutputValidationPolicy =
  {
    candidateCoverage: 'subset',
    evidenceScope: 'same-candidate',
    unknownFields: 'reject',
    autoRepair: false,
  };

const describeReceived = (value: unknown): string => {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (value instanceof Date) {
    return 'Date';
  }
  if (value instanceof Map) {
    return 'Map';
  }
  if (value instanceof Set) {
    return 'Set';
  }
  if (typeof value === 'string') {
    return value.length <= 80 ? JSON.stringify(value) : `string(length=${value.length})`;
  }
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'undefined'
  ) {
    return String(value);
  }
  return typeof value;
};

const fail = (
  code: AnalysisOutputValidationErrorCode,
  path: string,
  message: string,
  expected?: string,
  received?: unknown,
): never => {
  throw new AnalysisOutputValidationError({
    code,
    path,
    message,
    ...(expected !== undefined ? { expected } : {}),
    received: describeReceived(received),
  });
};

const expectRecord = (
  value: unknown,
  path: string,
  code: AnalysisOutputValidationErrorCode,
): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(code, path, 'Era esperado um objeto simples.', 'object', value);
  }
  const prototype = Object.getPrototypeOf(value) as unknown;
  if (prototype !== Object.prototype && prototype !== null) {
    return fail(code, path, 'Era esperado um objeto simples.', 'plain object', value);
  }
  if (Reflect.ownKeys(value).some((key) => typeof key === 'symbol')) {
    return fail(
      code,
      path,
      'Objetos com chaves Symbol não são aceitos.',
      'string keys',
      value,
    );
  }
  return value as Record<string, unknown>;
};

const expectOnlyKeys = (
  record: Record<string, unknown>,
  allowedKeys: readonly string[],
  path: string,
  code: AnalysisOutputValidationErrorCode,
) => {
  const allowed = new Set(allowedKeys);
  const unknownKey = Object.keys(record).find((key) => !allowed.has(key));
  if (unknownKey !== undefined) {
    fail(
      code,
      `${path}.${unknownKey}`,
      `O campo ${unknownKey} não pertence ao contrato de saída.`,
      allowedKeys.join(' | '),
      record[unknownKey],
    );
  }
};

const expectNonEmptyString = (
  value: unknown,
  path: string,
  code: AnalysisOutputValidationErrorCode,
): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return fail(
      code,
      path,
      'Era esperada uma string não vazia.',
      'non-empty string',
      value,
    );
  }
  return value;
};

const expectStringCollection = (
  value: unknown,
  path: string,
  code: AnalysisOutputValidationErrorCode,
  rejectDuplicates = false,
): string[] => {
  if (!Array.isArray(value)) {
    return fail(code, path, 'Era esperado um array de strings.', 'string[]', value);
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const [index, item] of value.entries()) {
    const text = expectNonEmptyString(item, `${path}[${index}]`, code);
    if (rejectDuplicates && seen.has(text)) {
      fail(
        code,
        `${path}[${index}]`,
        'A coleção não aceita strings duplicadas.',
        'unique strings',
        text,
      );
    }
    seen.add(text);
    result.push(text);
  }
  return result;
};

const expectAttentionLevel = (
  value: unknown,
  path: string,
): TrademarkPreliminaryAttentionLevel => {
  if (
    value === 'low' ||
    value === 'moderate' ||
    value === 'high' ||
    value === 'indeterminate'
  ) {
    return value;
  }
  return fail(
    'INVALID_ATTENTION_LEVEL',
    path,
    'Nível de atenção inválido.',
    'low | moderate | high | indeterminate',
    value,
  );
};

const expectFindingLevel = (
  value: unknown,
  path: string,
): TrademarkAssessmentFindingLevel => {
  if (
    value === 'supporting' ||
    value === 'attention' ||
    value === 'neutral' ||
    value === 'indeterminate'
  ) {
    return value;
  }
  return fail(
    'INVALID_DIMENSION',
    path,
    'Nível da dimensão inválido.',
    'supporting | attention | neutral | indeterminate',
    value,
  );
};

const validateDimension = (
  value: unknown,
  path: string,
): TrademarkAssessmentDimension => {
  const record = expectRecord(value, path, 'INVALID_DIMENSION');
  expectOnlyKeys(
    record,
    ['level', 'factualBasis', 'conciseInference'],
    path,
    'INVALID_DIMENSION',
  );
  return {
    level: expectFindingLevel(record.level, `${path}.level`),
    factualBasis: expectStringCollection(
      record.factualBasis,
      `${path}.factualBasis`,
      'INVALID_FACTUAL_BASIS',
      true,
    ),
    conciseInference: expectNonEmptyString(
      record.conciseInference,
      `${path}.conciseInference`,
      'INVALID_INFERENCE',
    ),
  };
};

const isAllowedEvidenceField = (
  value: string,
  allowedFields: readonly TrademarkEvidenceField[],
): value is TrademarkEvidenceField =>
  (KNOWN_EVIDENCE_FIELDS as readonly string[]).includes(value) &&
  (allowedFields as readonly string[]).includes(value);

const isEvidenceAvailable = (
  field: TrademarkEvidenceField,
  candidate: ContextCandidate,
): boolean => {
  switch (field) {
    case 'concessionDate':
    case 'validityDate':
    case 'representative':
      return candidate[field] !== undefined;
    case 'classSpecifications':
      return candidate.classes.length > 0;
    default:
      return true;
  }
};

const validateEvidenceReference = (
  value: unknown,
  path: string,
  candidate: ContextCandidate,
  candidateByProcess: ReadonlyMap<string, ContextCandidate>,
  allowedFields: readonly TrademarkEvidenceField[],
): TrademarkEvidenceReference => {
  const record = expectRecord(value, path, 'INVALID_EVIDENCE_REFERENCE');
  expectOnlyKeys(
    record,
    ['processNumber', 'fields'],
    path,
    'INVALID_EVIDENCE_REFERENCE',
  );
  const processNumber = expectNonEmptyString(
    record.processNumber,
    `${path}.processNumber`,
    'INVALID_EVIDENCE_REFERENCE',
  );
  if (!candidateByProcess.has(processNumber)) {
    fail(
      'UNKNOWN_EVIDENCE_PROCESS',
      `${path}.processNumber`,
      'A evidência referencia um processo ausente do contexto.',
      'known processNumber',
      processNumber,
    );
  }
  if (processNumber !== candidate.processNumber) {
    fail(
      'INVALID_EVIDENCE_REFERENCE',
      `${path}.processNumber`,
      'Referências cruzadas entre candidatos não são permitidas no contrato 1.0.',
      candidate.processNumber,
      processNumber,
    );
  }
  const fieldValues = record.fields;
  if (!Array.isArray(fieldValues) || fieldValues.length === 0) {
    return fail(
      'INVALID_EVIDENCE_REFERENCE',
      `${path}.fields`,
      'A referência deve informar ao menos um campo de evidência.',
      'non-empty evidence field array',
      fieldValues,
    );
  }
  const fields: TrademarkEvidenceField[] = [];
  const seen = new Set<string>();
  for (const [index, fieldValue] of fieldValues.entries()) {
    const field = expectNonEmptyString(
      fieldValue,
      `${path}.fields[${index}]`,
      'INVALID_EVIDENCE_FIELD',
    );
    if (!isAllowedEvidenceField(field, allowedFields)) {
      return fail(
        'INVALID_EVIDENCE_FIELD',
        `${path}.fields[${index}]`,
        'Campo de evidência fora do vocabulário permitido.',
        allowedFields.join(' | '),
        field,
      );
    }
    if (!isEvidenceAvailable(field, candidate)) {
      fail(
        'INVALID_EVIDENCE_REFERENCE',
        `${path}.fields[${index}]`,
        'O campo de evidência não está disponível para este candidato.',
        'available candidate field',
        field,
      );
    }
    if (seen.has(field)) {
      fail(
        'INVALID_EVIDENCE_REFERENCE',
        `${path}.fields[${index}]`,
        'A referência não aceita campos duplicados.',
        'unique evidence fields',
        field,
      );
    }
    seen.add(field);
    fields.push(field);
  }
  return { processNumber, fields };
};

const validateCandidate = (
  value: unknown,
  index: number,
  candidateByProcess: ReadonlyMap<string, ContextCandidate>,
  allowedEvidenceFields: readonly TrademarkEvidenceField[],
): TrademarkCandidateAssessment => {
  const path = `$.candidates[${index}]`;
  const record = expectRecord(value, path, 'INVALID_CANDIDATE');
  expectOnlyKeys(
    record,
    [
      'rank',
      'processNumber',
      'mark',
      'nominativeAssessment',
      'phoneticAssessment',
      'conceptualAssessment',
      'goodsServicesAssessment',
      'proceduralObservations',
      'attentionLevel',
      'rationale',
      'evidenceReferences',
    ],
    path,
    'INVALID_CANDIDATE',
  );
  const processNumber = expectNonEmptyString(
    record.processNumber,
    `${path}.processNumber`,
    'INVALID_CANDIDATE',
  );
  const contextCandidate = candidateByProcess.get(processNumber);
  if (contextCandidate === undefined) {
    return fail(
      'UNKNOWN_PROCESS_NUMBER',
      `${path}.processNumber`,
      'O candidato não existe no contexto do prompt.',
      'known processNumber',
      processNumber,
    );
  }
  if (!Number.isInteger(record.rank) || record.rank !== contextCandidate.rank) {
    return fail(
      'INVALID_CANDIDATE',
      `${path}.rank`,
      'O rank não corresponde ao candidato do contexto.',
      String(contextCandidate.rank),
      record.rank,
    );
  }
  const mark = expectNonEmptyString(
    record.mark,
    `${path}.mark`,
    'INVALID_CANDIDATE',
  );
  if (mark !== contextCandidate.mark) {
    return fail(
      'INVALID_CANDIDATE',
      `${path}.mark`,
      'A marca não corresponde ao candidato do contexto.',
      contextCandidate.mark,
      mark,
    );
  }
  if (!Array.isArray(record.evidenceReferences)) {
    return fail(
      'INVALID_EVIDENCE_REFERENCE',
      `${path}.evidenceReferences`,
      'Era esperado um array de referências de evidência.',
      'evidence reference array',
      record.evidenceReferences,
    );
  }

  const optionalDimensions = [
    'nominativeAssessment',
    'phoneticAssessment',
    'conceptualAssessment',
    'goodsServicesAssessment',
    'proceduralObservations',
  ] as const;
  const dimensions: Partial<
    Pick<TrademarkCandidateAssessment, (typeof optionalDimensions)[number]>
  > = {};
  for (const dimension of optionalDimensions) {
    if (Object.hasOwn(record, dimension)) {
      dimensions[dimension] = validateDimension(
        record[dimension],
        `${path}.${dimension}`,
      );
    }
  }

  return {
    rank: contextCandidate.rank,
    processNumber,
    mark,
    ...dimensions,
    attentionLevel: expectAttentionLevel(
      record.attentionLevel,
      `${path}.attentionLevel`,
    ),
    rationale: expectNonEmptyString(
      record.rationale,
      `${path}.rationale`,
      'INVALID_CANDIDATE',
    ),
    evidenceReferences: record.evidenceReferences.map((reference, refIndex) =>
      validateEvidenceReference(
        reference,
        `${path}.evidenceReferences[${refIndex}]`,
        contextCandidate,
        candidateByProcess,
        allowedEvidenceFields,
      ),
    ),
  };
};

const validateSubject = (
  value: unknown,
  prompt: TrademarkAnalysisPrompt,
): TrademarkPreliminaryAnalysisOutput['subject'] => {
  const path = '$.subject';
  const record = expectRecord(value, path, 'INVALID_SUBJECT');
  expectOnlyKeys(
    record,
    ['mark', 'businessDescription'],
    path,
    'INVALID_SUBJECT',
  );
  const mark = expectNonEmptyString(
    record.mark,
    `${path}.mark`,
    'INVALID_SUBJECT',
  );
  if (mark !== prompt.context.subject.mark) {
    return fail(
      'INVALID_SUBJECT',
      `${path}.mark`,
      'A marca do subject diverge do contexto.',
      prompt.context.subject.mark,
      mark,
    );
  }
  if (!Object.hasOwn(record, 'businessDescription')) {
    return { mark };
  }
  const businessDescription = expectNonEmptyString(
    record.businessDescription,
    `${path}.businessDescription`,
    'INVALID_SUBJECT',
  );
  if (
    prompt.context.subject.businessDescription === undefined ||
    businessDescription !== prompt.context.subject.businessDescription
  ) {
    return fail(
      'INVALID_SUBJECT',
      `${path}.businessDescription`,
      'A descrição do negócio diverge do contexto.',
      'same value as context.subject.businessDescription',
      businessDescription,
    );
  }
  return { mark, businessDescription };
};

const validateOverallAttention = (
  value: unknown,
): TrademarkPreliminaryAnalysisOutput['overallAttention'] => {
  const path = '$.overallAttention';
  const record = expectRecord(value, path, 'INVALID_OVERALL_ATTENTION');
  expectOnlyKeys(
    record,
    ['level', 'rationale', 'factualBasis'],
    path,
    'INVALID_OVERALL_ATTENTION',
  );
  return {
    level: expectAttentionLevel(record.level, `${path}.level`),
    rationale: expectNonEmptyString(
      record.rationale,
      `${path}.rationale`,
      'INVALID_OVERALL_ATTENTION',
    ),
    factualBasis: expectStringCollection(
      record.factualBasis,
      `${path}.factualBasis`,
      'INVALID_FACTUAL_BASIS',
      true,
    ),
  };
};

export const validateTrademarkPreliminaryAnalysisOutput = (
  prompt: TrademarkAnalysisPrompt,
  value: unknown,
): TrademarkPreliminaryAnalysisOutput => {
  const record = expectRecord(value, '$', 'INVALID_OUTPUT');
  expectOnlyKeys(
    record,
    [
      'outputSchemaVersion',
      'subject',
      'summary',
      'candidates',
      'favorablePoints',
      'attentionPoints',
      'overallAttention',
      'limitations',
    ],
    '$',
    'INVALID_OUTPUT',
  );
  if (record.outputSchemaVersion !== SUPPORTED_OUTPUT_SCHEMA_VERSION) {
    return fail(
      'UNSUPPORTED_OUTPUT_SCHEMA_VERSION',
      '$.outputSchemaVersion',
      'A versão do schema de saída não é suportada.',
      SUPPORTED_OUTPUT_SCHEMA_VERSION,
      record.outputSchemaVersion,
    );
  }
  if (!Array.isArray(record.candidates)) {
    return fail(
      'INVALID_OUTPUT',
      '$.candidates',
      'Era esperado um array de candidatos.',
      'candidate array',
      record.candidates,
    );
  }

  const candidateByProcess = new Map<
    string,
    ContextCandidate
  >(
    prompt.context.candidates.items.map((candidate) => [
      candidate.processNumber,
      candidate,
    ] as const),
  );
  const seenCandidates = new Set<string>();
  const candidates = record.candidates.map((candidateValue, index) => {
    const candidate = validateCandidate(
      candidateValue,
      index,
      candidateByProcess,
      prompt.outputContract.evidenceReference.allowedFields,
    );
    if (seenCandidates.has(candidate.processNumber)) {
      return fail(
        'DUPLICATE_CANDIDATE',
        `$.candidates[${index}].processNumber`,
        'O mesmo processNumber foi avaliado mais de uma vez.',
        'unique processNumber',
        candidate.processNumber,
      );
    }
    seenCandidates.add(candidate.processNumber);
    return candidate;
  });

  return {
    outputSchemaVersion: SUPPORTED_OUTPUT_SCHEMA_VERSION,
    subject: validateSubject(record.subject, prompt),
    summary: expectNonEmptyString(
      record.summary,
      '$.summary',
      'INVALID_OUTPUT',
    ),
    candidates,
    favorablePoints: expectStringCollection(
      record.favorablePoints,
      '$.favorablePoints',
      'INVALID_STRING_COLLECTION',
    ),
    attentionPoints: expectStringCollection(
      record.attentionPoints,
      '$.attentionPoints',
      'INVALID_STRING_COLLECTION',
    ),
    overallAttention: validateOverallAttention(record.overallAttention),
    limitations: expectStringCollection(
      record.limitations,
      '$.limitations',
      'INVALID_LIMITATIONS',
    ),
  };
};
