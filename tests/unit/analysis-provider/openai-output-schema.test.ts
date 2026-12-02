import { describe, expect, it } from 'vitest';

import {
  buildTrademarkAnalysisPrompt,
  openAITrademarkAnalysisOutputFormat,
  trademarkPreliminaryAnalysisOutputJsonSchemaV1,
  type TrademarkAnalysisContext,
} from '../../../src/index.js';

const asRecord = (value: unknown): Record<string, unknown> => {
  expect(value).toBeTypeOf('object');
  expect(value).not.toBeNull();
  expect(Array.isArray(value)).toBe(false);
  return value as Record<string, unknown>;
};

const asArray = (value: unknown): unknown[] => {
  expect(Array.isArray(value)).toBe(true);
  return value as unknown[];
};

const schemaProperties = asRecord(
  trademarkPreliminaryAnalysisOutputJsonSchemaV1.properties,
);
const definitions = asRecord(
  trademarkPreliminaryAnalysisOutputJsonSchemaV1.$defs,
);

describe('trademarkPreliminaryAnalysisOutputJsonSchemaV1', () => {
  it('define Structured Outputs estrito com nome versionado', () => {
    expect(openAITrademarkAnalysisOutputFormat).toMatchObject({
      type: 'json_schema',
      strict: true,
      name: 'trademark_preliminary_analysis_1_0',
    });
  });

  it('define raiz object sem anyOf', () => {
    expect(trademarkPreliminaryAnalysisOutputJsonSchemaV1.type).toBe('object');
    expect(trademarkPreliminaryAnalysisOutputJsonSchemaV1).not.toHaveProperty(
      'anyOf',
    );
  });

  it('fecha campos adicionais na raiz', () => {
    expect(
      trademarkPreliminaryAnalysisOutputJsonSchemaV1.additionalProperties,
    ).toBe(false);
  });

  it('mantém os campos raiz obrigatórios do outputContract', () => {
    const context: TrademarkAnalysisContext = {
      schemaVersion: '1.0',
      subject: { mark: 'ALPHA', normalizedMark: 'ALPHA' },
      search: {
        plannedQueries: 0,
        occurrences: 0,
        uniqueResults: 0,
        candidatesAnalyzed: 0,
      },
      candidates: {
        items: [],
        included: 0,
        total: 0,
        truncated: false,
      },
    };
    const prompt = buildTrademarkAnalysisPrompt(context);
    expect(
      trademarkPreliminaryAnalysisOutputJsonSchemaV1.required,
    ).toEqual(prompt.outputContract.rootRequiredFields);
  });

  it('restringe outputSchemaVersion a 1.0', () => {
    expect(asRecord(schemaProperties.outputSchemaVersion).enum).toEqual(['1.0']);
  });

  it('modela subject com e sem businessDescription sem null', () => {
    const variants = asArray(asRecord(schemaProperties.subject).anyOf);
    expect(variants).toEqual([
      { $ref: '#/$defs/subjectWithoutBusinessDescription' },
      { $ref: '#/$defs/subjectWithBusinessDescription' },
    ]);
  });

  it('contém candidates como coleção estruturada', () => {
    const candidates = asRecord(schemaProperties.candidates);
    expect(candidates.type).toBe('array');
    expect(asArray(asRecord(candidates.items).anyOf)).toHaveLength(32);
  });

  it('cada variante de candidato exige todas as propriedades declaradas', () => {
    const candidates = asRecord(schemaProperties.candidates);
    const variants = asArray(asRecord(candidates.items).anyOf);
    for (const variant of variants) {
      const record = asRecord(variant);
      expect(new Set(asArray(record.required))).toEqual(
        new Set(Object.keys(asRecord(record.properties))),
      );
      expect(record.additionalProperties).toBe(false);
    }
  });

  it('cobre ausência e presença de todas as dimensões opcionais', () => {
    const candidates = asRecord(schemaProperties.candidates);
    const variants = asArray(asRecord(candidates.items).anyOf).map(asRecord);
    const requiredSets = variants.map((variant) =>
      asArray(variant.required).map(String),
    );
    expect(
      requiredSets.some((fields) => fields.length === 6),
    ).toBe(true);
    expect(
      requiredSets.some((fields) =>
        [
          'nominativeAssessment',
          'phoneticAssessment',
          'conceptualAssessment',
          'goodsServicesAssessment',
          'proceduralObservations',
        ].every((field) => fields.includes(field)),
      ),
    ).toBe(true);
  });

  it('restringe attention levels conforme o contrato', () => {
    const overall = asRecord(definitions.overallAttention);
    const properties = asRecord(overall.properties);
    expect(asRecord(properties.level).enum).toEqual([
      'low',
      'moderate',
      'high',
      'indeterminate',
    ]);
  });

  it('restringe finding levels das dimensões', () => {
    const dimension = asRecord(definitions.assessmentDimension);
    const properties = asRecord(dimension.properties);
    expect(asRecord(properties.level).enum).toEqual([
      'supporting',
      'attention',
      'neutral',
      'indeterminate',
    ]);
  });

  it('mantém os três campos obrigatórios de cada dimensão', () => {
    expect(asRecord(definitions.assessmentDimension).required).toEqual([
      'level',
      'factualBasis',
      'conciseInference',
    ]);
  });

  it('restringe os campos de evidenceReferences', () => {
    const evidence = asRecord(definitions.evidenceReference);
    const properties = asRecord(evidence.properties);
    const fields = asRecord(properties.fields);
    expect(asRecord(fields.items).enum).toEqual([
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
    ]);
    expect(fields.minItems).toBe(1);
  });

  it('mantém overallAssessment representado por overallAttention', () => {
    expect(schemaProperties.overallAttention).toEqual({
      $ref: '#/$defs/overallAttention',
    });
    expect(asRecord(definitions.overallAttention).required).toEqual([
      'level',
      'rationale',
      'factualBasis',
    ]);
  });

  it('mantém favorablePoints, attentionPoints e limitations como string arrays', () => {
    for (const field of [
      'favorablePoints',
      'attentionPoints',
      'limitations',
    ]) {
      const property = asRecord(schemaProperties[field]);
      expect(property.type).toBe('array');
      expect(asRecord(property.items).type).toBe('string');
    }
  });
});
