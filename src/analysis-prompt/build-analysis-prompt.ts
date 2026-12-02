import type { TrademarkAnalysisContext } from '../analysis-context/analysis-context.types.js';
import { AnalysisPromptError } from './analysis-prompt.error.js';
import type {
  TrademarkAnalysisOutputContract,
  TrademarkAnalysisPrompt,
} from './analysis-prompt.types.js';

const PROMPT_VERSION = '1.0' as const;
const SUPPORTED_CONTEXT_SCHEMA_VERSION = '1.0' as const;
const OUTPUT_SCHEMA_VERSION = '1.0' as const;

const SYSTEM_INSTRUCTION = [
  'Você realiza uma PRÉ-ANÁLISE ASSISTIDA DE MARCA, preliminar e sujeita a revisão humana; não produz parecer definitivo.',
  'Diferencie sempre FATO, proveniente do contexto, de INFERÊNCIA, produzida na avaliação. Forneça apenas justificativas concisas e auditáveis, sem expor raciocínio interno detalhado.',
  'Não afirme deferimento ou indeferimento como certeza. Não invente jurisprudência, decisões do INPI, conteúdo de processos ou qualquer dado ausente.',
  'Não trate o score de tipo computational-nominative-similarity como risco jurídico ou como probabilidade de oposição, indeferimento ou sucesso; ele é somente um sinal auxiliar de similaridade textual.',
  'Não presuma conflito automático por coincidência de classe e não presuma ausência de conflito por classes diferentes.',
  'Não transforme ausência de resultados em garantia de registrabilidade.',
  'Fundamente afirmações específicas sobre candidato no processNumber correspondente e nas referências de evidência permitidas.',
  'Conhecimento geral só pode contextualizar a análise; não pode substituir nem criar fatos específicos sobre os candidatos.',
  'Quando faltarem dados, declare a insuficiência e use indeterminate; nunca complete informação por suposição.',
  'Não trate coleção com truncated igual a true como conjunto completo e reconheça explicitamente a limitação.',
  'Se businessDescription existir, ela pode apoiar a avaliação da relação mercadológica, mas deve ser tratada como informação fornecida pelo usuário: não invente atividades, não infira CNAE e não apresente classe Nice inferida como fato.',
  'Use somente o contexto sanitizado. Não reconstrua campos excluídos, não acrescente dados pessoais desnecessários e não transforme holder, representative ou client em perfil de pessoa ou organização.',
].join('\n');

const TASK_INSTRUCTION = [
  'Produza um objeto JSON compatível com outputContract para a pré-análise assistida da marca informada em context.subject.',
  'Avalie somente quando houver base suficiente os aspectos nominativo, fonético, conceitual, de produtos e serviços e as observações processuais dos candidatos fornecidos.',
  'Para cada candidato avaliado, preserve rank, processNumber e mark, atribua um nível preliminar de atenção, apresente justificativa concisa e inclua evidenceReferences.',
  'Use factualBasis para fatos extraídos do contexto e conciseInference para a inferência resumida. Não forneça cadeia de raciocínio detalhada.',
  'O nível low, moderate, high ou indeterminate representa atenção ou relevância preliminar, nunca probabilidade estatística ou conclusão jurídica.',
  'Registre nas limitations toda insuficiência relevante, inclusive dados truncados ou dimensões que não puderam ser avaliadas.',
].join('\n');

const buildOutputContract = (): TrademarkAnalysisOutputContract => ({
  outputSchemaVersion: OUTPUT_SCHEMA_VERSION,
  format: 'json-object',
  rootRequiredFields: [
    'outputSchemaVersion',
    'subject',
    'summary',
    'candidates',
    'favorablePoints',
    'attentionPoints',
    'overallAttention',
    'limitations',
  ],
  subjectRequiredFields: ['mark'],
  subjectOptionalFields: ['businessDescription'],
  candidateRequiredFields: [
    'rank',
    'processNumber',
    'mark',
    'attentionLevel',
    'rationale',
    'evidenceReferences',
  ],
  optionalCandidateAssessmentFields: [
    'nominativeAssessment',
    'phoneticAssessment',
    'conceptualAssessment',
    'goodsServicesAssessment',
    'proceduralObservations',
  ],
  assessmentDimensionRequiredFields: [
    'level',
    'factualBasis',
    'conciseInference',
  ],
  overallAttentionRequiredFields: ['level', 'rationale', 'factualBasis'],
  allowedAttentionLevels: ['low', 'moderate', 'high', 'indeterminate'],
  allowedFindingLevels: [
    'supporting',
    'attention',
    'neutral',
    'indeterminate',
  ],
  evidenceReference: {
    requiredFields: ['processNumber', 'fields'],
    allowedFields: [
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
    ],
  },
  rules: [
    'A saída deve ser um objeto JSON e seguir outputSchemaVersion 1.0.',
    'subject deve preservar mark e, quando disponível, businessDescription do contexto.',
    'Cada afirmação específica sobre candidato deve ser vinculada ao processNumber correspondente.',
    'factualBasis deve conter somente fatos do contexto; conciseInference deve conter apenas uma justificativa resumida.',
    'Avaliações sem base suficiente devem usar indeterminate ou ser omitidas quando opcionais.',
    'overallAttention.level é atenção preliminar, não risco ou probabilidade jurídica.',
    'Dados truncados e outras insuficiências devem aparecer em limitations.',
  ],
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const validateContext = (context: TrademarkAnalysisContext) => {
  if (
    !isRecord(context) ||
    typeof context.schemaVersion !== 'string' ||
    !isRecord(context.subject) ||
    typeof context.subject.mark !== 'string' ||
    typeof context.subject.normalizedMark !== 'string' ||
    !isRecord(context.search) ||
    !isRecord(context.candidates) ||
    !Array.isArray(context.candidates.items) ||
    typeof context.candidates.included !== 'number' ||
    typeof context.candidates.total !== 'number' ||
    typeof context.candidates.truncated !== 'boolean'
  ) {
    throw new AnalysisPromptError(
      'INVALID_CONTEXT',
      'O contexto sanitizado informado é inválido.',
    );
  }

  if (context.schemaVersion !== SUPPORTED_CONTEXT_SCHEMA_VERSION) {
    throw new AnalysisPromptError(
      'UNSUPPORTED_CONTEXT_SCHEMA',
      `O schema de contexto ${context.schemaVersion} não é suportado pelo prompt ${PROMPT_VERSION}.`,
    );
  }
};

export const buildTrademarkAnalysisPrompt = (
  context: TrademarkAnalysisContext,
): TrademarkAnalysisPrompt => {
  validateContext(context);

  return {
    promptVersion: PROMPT_VERSION,
    contextSchemaVersion: context.schemaVersion,
    systemInstruction: SYSTEM_INSTRUCTION,
    taskInstruction: TASK_INSTRUCTION,
    context,
    outputContract: buildOutputContract(),
  };
};
