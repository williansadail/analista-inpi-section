import OpenAI from 'openai';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';

import {
  AnalysisContextError,
  AnalysisOutputValidationError,
  AnalysisPromptError,
  AnalysisTransportError,
  analyzeTrademark,
  buildTrademarkAnalysisContext,
  buildTrademarkAnalysisPrompt,
  CandidateEnrichmentError,
  executeTrademarkAnalysisProvider,
  InpiHttpClient,
  InpiHttpError,
  InpiParserError,
  InpiProcessParserError,
  interpretTrademarkAnalysis,
  OpenAIAnalysisProviderError,
  OpenAITrademarkAnalysisProvider,
  SearchExecutionError,
  SearchStrategyError,
  SimilarityRankingError,
  TechnicalInterpretationError,
  TrademarkAnalysisError,
  type CandidateEnrichmentClient,
  type InpiSearchClient,
  type OpenAIResponsesClient,
  type TrademarkAnalysisContextLimits,
  type TrademarkSearchQuery,
  type TrademarkSearchResult,
} from '../../../src/index.js';

const integrationTestsEnabled =
  process.env.RUN_FULL_ANALYSIS_INTEGRATION_TESTS === 'true';

const MODEL = 'gpt-5.6-terra';
const MARK = 'DUOLINGO';
const BUSINESS_DESCRIPTION =
  'Serviços educacionais digitais para aprendizagem de idiomas.';
const ENRICHMENT_LIMIT = 1;
const CONTEXT_LIMITS: TrademarkAnalysisContextLimits = {
  maxCandidates: 1,
  maxSpecificationsPerClass: 3,
  maxPublicationsPerCandidate: 3,
  maxPetitionsPerCandidate: 3,
};

interface SafeResponseMetadata {
  responseId: string;
  effectiveModel: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

const collectObjectKeys = (value: unknown, keys = new Set<string>()) => {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectObjectKeys(item, keys);
    }
    return keys;
  }
  if (typeof value !== 'object' || value === null) {
    return keys;
  }
  for (const [key, child] of Object.entries(value)) {
    keys.add(key.toLowerCase());
    collectObjectKeys(child, keys);
  }
  return keys;
};

const describeFailure = (error: unknown) => {
  if (
    error instanceof InpiHttpError ||
    error instanceof InpiParserError ||
    error instanceof InpiProcessParserError
  ) {
    return { layer: 'inpi', code: error.code };
  }
  if (error instanceof SearchStrategyError) {
    return { layer: 'search-strategy', code: error.code };
  }
  if (error instanceof SearchExecutionError) {
    return { layer: 'search-execution', code: error.code };
  }
  if (error instanceof SimilarityRankingError) {
    return { layer: 'similarity-ranking', code: error.code };
  }
  if (error instanceof CandidateEnrichmentError) {
    return { layer: 'candidate-enrichment', code: error.code };
  }
  if (error instanceof TrademarkAnalysisError) {
    return { layer: 'trademark-analysis', code: error.code };
  }
  if (error instanceof TechnicalInterpretationError) {
    return { layer: 'technical-interpretation', code: error.code };
  }
  if (error instanceof AnalysisContextError) {
    return { layer: 'analysis-context', code: error.code };
  }
  if (error instanceof AnalysisPromptError) {
    return { layer: 'analysis-prompt', code: error.code };
  }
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
  'Full trademark analysis (INPI and OpenAI real)',
  () => {
    it('executa uma única composição real com DUOLINGO e enrichmentLimit 1', async () => {
      const apiKey = process.env.OPENAI_API_KEY;
      if (typeof apiKey !== 'string' || apiKey.trim().length === 0) {
        throw new OpenAIAnalysisProviderError(
          'OPENAI_INVALID_CONFIGURATION',
          'RUN_FULL_ANALYSIS_INTEGRATION_TESTS=true exige OPENAI_API_KEY no ambiente.',
        );
      }

      let planSearches = 0;
      let relocationSearches = 0;
      let detailOperations = 0;
      let responsesCreateCalls = 0;
      let responseMetadata: SafeResponseMetadata | undefined;

      const createSearchClient = (): InpiSearchClient => {
        const client = new InpiHttpClient();
        return {
          searchTrademark: async (query: TrademarkSearchQuery) => {
            planSearches += 1;
            return client.searchTrademark(query);
          },
        };
      };
      const createEnrichmentClient = (): CandidateEnrichmentClient => {
        const client = new InpiHttpClient();
        return {
          searchTrademark: async (query: TrademarkSearchQuery) => {
            relocationSearches += 1;
            return client.searchTrademark(query);
          },
          getTrademarkProcess: async (result: TrademarkSearchResult) => {
            detailOperations += 1;
            return client.getTrademarkProcess(result);
          },
        };
      };

      try {
        const analysis = await analyzeTrademark(
          { mark: MARK, enrichmentLimit: ENRICHMENT_LIMIT },
          { createSearchClient, createEnrichmentClient },
        );
        expect(analysis.input).toEqual({
          mark: MARK,
          enrichmentLimit: ENRICHMENT_LIMIT,
        });
        expect(analysis.selectedCandidates.length).toBeLessThanOrEqual(
          ENRICHMENT_LIMIT,
        );
        expect(analysis.enrichedCandidates).toHaveLength(
          analysis.selectedCandidates.length,
        );
        expect(planSearches).toBe(analysis.plan.queries.length);
        expect(detailOperations).toBe(analysis.enrichedCandidates.length);
        expect(relocationSearches).toBeLessThanOrEqual(
          analysis.logicalBudget.estimatedMaximumRelocationSearches,
        );

        const interpretation = interpretTrademarkAnalysis(analysis);
        expect(interpretation.targetMark).toBe(MARK);
        expect(interpretation.candidateSummaries).toHaveLength(
          analysis.enrichedCandidates.length,
        );

        const context = buildTrademarkAnalysisContext(interpretation, {
          businessDescription: BUSINESS_DESCRIPTION,
          limits: CONTEXT_LIMITS,
        });
        expect(context.schemaVersion).toBe('1.0');
        expect(context.subject).toMatchObject({
          mark: MARK,
          businessDescription: BUSINESS_DESCRIPTION,
        });
        expect(context.candidates.included).toBeLessThanOrEqual(
          CONTEXT_LIMITS.maxCandidates,
        );
        expect(context.candidates.total).toBe(
          interpretation.candidateSummaries.length,
        );
        expect(context.candidates.items.map(({ processNumber }) => processNumber)).toEqual(
          interpretation.candidateSummaries
            .slice(0, CONTEXT_LIMITS.maxCandidates)
            .map(({ facts }) => facts.processNumber),
        );

        const contextKeys = collectObjectKeys(context);
        for (const forbiddenKey of [
          'codpedido',
          'cookie',
          'cookies',
          'session',
          'href',
          'rawhtml',
          'sourcedetail',
          'weakmap',
        ]) {
          expect(contextKeys.has(forbiddenKey)).toBe(false);
        }
        expect(() => JSON.stringify(context)).not.toThrow();

        const prompt = buildTrademarkAnalysisPrompt(context);
        expect(prompt.promptVersion).toBe('1.0');
        expect(prompt.contextSchemaVersion).toBe('1.0');
        expect(prompt.context).toBe(context);
        expect(prompt.outputContract.outputSchemaVersion).toBe('1.0');

        const sdk = new OpenAI({ apiKey, maxRetries: 0 });
        const openAIClient: OpenAIResponsesClient = {
          create: async (request) => {
            if (responsesCreateCalls !== 0) {
              throw new Error(
                'O teste completo permite no máximo uma chamada responses.create().',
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
          client: openAIClient,
        });
        const output = await executeTrademarkAnalysisProvider(provider, prompt);

        expect(responsesCreateCalls).toBe(1);
        expect(responseMetadata).toBeDefined();
        expect(output.outputSchemaVersion).toBe('1.0');
        expect(output.subject.mark).toBe(context.subject.mark);

        const contextCandidates = new Map(
          context.candidates.items.map((candidate) => [
            candidate.processNumber,
            candidate,
          ]),
        );
        expect(output.candidates.length).toBeLessThanOrEqual(
          contextCandidates.size,
        );
        for (const candidate of output.candidates) {
          const contextCandidate = contextCandidates.get(candidate.processNumber);
          expect(contextCandidate).toBeDefined();
          expect(candidate.rank).toBe(contextCandidate?.rank);
          expect(candidate.mark).toBe(contextCandidate?.mark);
        }
        expect(() => JSON.stringify(output)).not.toThrow();

        process.stdout.write(
          `${JSON.stringify({
            result: 'PASS',
            mark: MARK,
            contextCandidates: context.candidates.included,
            contextProcessNumbers: context.candidates.items.map(
              ({ processNumber }) => processNumber,
            ),
            inpi: {
              plannedQueries: analysis.statistics.plannedQueries,
              totalOccurrences: analysis.statistics.totalOccurrences,
              totalUniqueResults: analysis.statistics.uniqueResults,
              selected: analysis.statistics.selectedCandidates,
              enriched: analysis.statistics.enrichedCandidates,
              logicalBudget: analysis.logicalBudget,
              logicalOperations: {
                planSearches,
                relocationSearches,
                detailOperations,
              },
            },
            openAI: {
              requestedModel: MODEL,
              ...responseMetadata,
              responsesCreateCalls,
            },
            outputSchemaVersion: output.outputSchemaVersion,
            assessments: output.candidates.length,
          })}\n`,
        );
      } catch (error: unknown) {
        process.stderr.write(
          `${JSON.stringify({
            result: 'FAIL',
            mark: MARK,
            responsesCreateCalls,
            ...describeFailure(error),
          })}\n`,
        );
        throw error;
      }
    });
  },
);
