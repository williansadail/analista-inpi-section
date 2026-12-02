import OpenAI from 'openai';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';

import {
  AnalysisOutputValidationError,
  AnalysisTransportError,
  buildTrademarkAnalysisPrompt,
  executeTrademarkAnalysisProvider,
  OpenAIAnalysisProviderError,
  OpenAITrademarkAnalysisProvider,
  type OpenAIResponsesClient,
  type TrademarkAnalysisContext,
} from '../../../src/index.js';

const integrationTestsEnabled =
  process.env.RUN_OPENAI_INTEGRATION_TESTS === 'true';

const MODEL = 'gpt-5.6-terra';
const TARGET_MARK = 'AURIVIA NEXUS';
const CANDIDATE_PROCESS_NUMBER = 'FICTITIOUS-PROCESS-001';

interface SafeResponseMetadata {
  responseId: string;
  effectiveModel: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

const buildSyntheticContext = (): TrademarkAnalysisContext => ({
  schemaVersion: '1.0',
  subject: {
    mark: TARGET_MARK,
    normalizedMark: TARGET_MARK,
    businessDescription: 'Software fictício para organização de tarefas.',
  },
  search: {
    plannedQueries: 1,
    occurrences: 1,
    uniqueResults: 1,
    candidatesAnalyzed: 1,
  },
  candidates: {
    items: [
      {
        rank: 1,
        processNumber: CANDIDATE_PROCESS_NUMBER,
        mark: 'AURIVIA NEXUS LAB',
        status: 'Situação processual fictícia para teste',
        presentation: 'Nominativa',
        nature: 'Produto e/ou serviço',
        holder: 'EMPRESA FICTÍCIA AURIVIA LTDA.',
        filingDate: '01/01/2026',
        nominativeSimilarity: {
          scoreType: 'computational-nominative-similarity',
          score: 91,
          exactMatch: false,
          normalizedExactMatch: false,
          metrics: {
            containment: 1,
            editSimilarity: 0.75,
            jaroWinkler: 0.93,
            tokenSimilarity: 0.67,
          },
        },
        provenance: {
          appearedInExactSearch: false,
          appearedInRadicalSearch: true,
          appearedInCandidateCoreSearch: false,
          origins: [
            {
              term: TARGET_MARK,
              mode: 'radical',
              reason: 'full-mark-radical',
            },
          ],
        },
        classes: [
          {
            code: '42',
            system: 'nice',
            edition: 'fictícia',
            specifications: {
              items: ['Software como serviço para organização de tarefas.'],
              included: 1,
              total: 1,
              truncated: false,
            },
          },
        ],
        publications: {
          items: [],
          included: 0,
          total: 0,
          truncated: false,
        },
        petitions: {
          items: [],
          included: 0,
          total: 0,
          truncated: false,
        },
      },
    ],
    included: 1,
    total: 1,
    truncated: false,
  },
});

const describeFailure = (error: unknown) => {
  if (error instanceof OpenAIAnalysisProviderError) {
    return { layer: 'openai-provider', code: error.providerCode };
  }
  if (error instanceof AnalysisTransportError) {
    return { layer: 'analysis-transport', code: error.code };
  }
  if (error instanceof AnalysisOutputValidationError) {
    return { layer: 'analysis-output-validation', code: error.code };
  }
  return { layer: 'unclassified', code: 'UNCLASSIFIED_ERROR' };
};

describe.skipIf(!integrationTestsEnabled)(
  'OpenAI trademark analysis provider (OpenAI real)',
  () => {
    it('executa uma única resposta estruturada pelo fluxo público completo', async () => {
      const apiKey = process.env.OPENAI_API_KEY;
      if (typeof apiKey !== 'string' || apiKey.trim().length === 0) {
        throw new OpenAIAnalysisProviderError(
          'OPENAI_INVALID_CONFIGURATION',
          'RUN_OPENAI_INTEGRATION_TESTS=true exige OPENAI_API_KEY no ambiente.',
        );
      }

      const prompt = buildTrademarkAnalysisPrompt(buildSyntheticContext());
      const sdk = new OpenAI({ apiKey, maxRetries: 0 });
      let responsesCreateCalls = 0;
      let responseMetadata: SafeResponseMetadata | undefined;

      const client: OpenAIResponsesClient = {
        create: async (request) => {
          if (responsesCreateCalls !== 0) {
            throw new Error(
              'O teste de integração permite no máximo uma chamada responses.create().',
            );
          }
          expect(request.model).toBe(MODEL);
          expect(request.store).toBe(false);
          expect(request.stream).toBe(false);
          expect(request.text.format).toMatchObject({
            type: 'json_schema',
            strict: true,
          });

          responsesCreateCalls += 1;
          const response = await sdk.responses.create(
            request as ResponseCreateParamsNonStreaming,
          );
          responseMetadata = {
            responseId: response.id,
            effectiveModel: response.model,
            ...(response.usage === undefined
              ? {}
              : {
                  usage: {
                    inputTokens: response.usage.input_tokens,
                    outputTokens: response.usage.output_tokens,
                    totalTokens: response.usage.total_tokens,
                  },
                }),
          };
          return response;
        },
      };

      const provider = new OpenAITrademarkAnalysisProvider({
        model: MODEL,
        client,
      });

      try {
        const output = await executeTrademarkAnalysisProvider(provider, prompt);

        expect(responsesCreateCalls).toBe(1);
        expect(output.outputSchemaVersion).toBe('1.0');
        expect(output.subject.mark).toBe(prompt.context.subject.mark);

        const expectedCandidates = new Map(
          prompt.context.candidates.items.map((candidate) => [
            candidate.processNumber,
            candidate,
          ]),
        );
        expect(output.candidates.length).toBeLessThanOrEqual(
          expectedCandidates.size,
        );
        for (const candidate of output.candidates) {
          const expectedCandidate = expectedCandidates.get(
            candidate.processNumber,
          );
          expect(expectedCandidate).toBeDefined();
          expect(candidate.rank).toBe(expectedCandidate?.rank);
          expect(candidate.mark).toBe(expectedCandidate?.mark);
        }
        expect(() => JSON.stringify(output)).not.toThrow();

        expect(responseMetadata).toBeDefined();
        console.info(
          'OpenAI trademark analysis integration summary',
          JSON.stringify({
            requestedModel: MODEL,
            ...responseMetadata,
            responsesCreateCalls,
            layers: {
              openaiProvider: 'success',
              analysisTransport: 'success',
              analysisOutputValidation: 'success',
            },
          }),
        );
      } catch (error: unknown) {
        console.error(
          'OpenAI trademark analysis integration failure',
          JSON.stringify({
            requestedModel: MODEL,
            responsesCreateCalls,
            ...describeFailure(error),
          }),
        );
        throw error;
      }
    });
  },
);
