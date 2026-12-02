import type {
  TrademarkSearchResponse,
  TrademarkSearchResult,
} from '../inpi/types/trademark-search.types.js';
import type {
  SearchQueryReason,
  TrademarkSearchPlan,
  TrademarkSearchPlanQuery,
} from '../search-strategy/trademark-search-plan.types.js';
import { SearchExecutionError } from './search-execution.error.js';
import type {
  ExecutedTrademarkResult,
  TrademarkQueryExecution,
  TrademarkResultOrigin,
  TrademarkSearchExecution,
  TrademarkSearchExecutionOptions,
} from './trademark-search-execution.types.js';

const VALID_MODES = new Set(['exact', 'radical']);
const VALID_REASONS = new Set<SearchQueryReason>([
  'full-mark-exact',
  'full-mark-radical',
  'candidate-core',
]);
const USEFUL_CHARACTER = /[\p{L}\p{N}]/u;

const queryIdentity = (query: TrademarkSearchPlanQuery) =>
  `${query.mode}\u0000${query.term}`;

const originIdentity = (origin: TrademarkResultOrigin) =>
  `${origin.mode}\u0000${origin.term}\u0000${origin.reason}`;

const validatePlan = (plan: TrademarkSearchPlan) => {
  if (!Array.isArray(plan.queries) || plan.queries.length === 0) {
    throw new SearchExecutionError(
      'EMPTY_PLAN',
      'O plano deve conter ao menos uma consulta.',
    );
  }

  const identities = new Set<string>();
  plan.queries.forEach((query, index) => {
    const normalizedTerm =
      typeof query.term === 'string'
        ? query.term.replace(/\s+/gu, ' ').trim()
        : '';
    if (
      !normalizedTerm ||
      normalizedTerm !== query.term ||
      !USEFUL_CHARACTER.test(query.term) ||
      !VALID_MODES.has(query.mode) ||
      !VALID_REASONS.has(query.reason)
    ) {
      throw new SearchExecutionError(
        'INVALID_QUERY',
        `A consulta ${index + 1} do plano é inválida.`,
      );
    }

    const identity = queryIdentity(query);
    if (identities.has(identity)) {
      throw new SearchExecutionError(
        'INVALID_QUERY',
        `A consulta ${index + 1} duplica termo e modalidade já presentes no plano.`,
      );
    }
    identities.add(identity);
  });
};

const hasValidResultShape = (result: TrademarkSearchResult) =>
  /^\d{9}$/.test(result.processNumber) &&
  [
    result.priority,
    result.mark,
    result.status,
    result.holder,
    result.class,
  ].every((value) => typeof value === 'string');

const validateResponse = (
  query: TrademarkSearchPlanQuery,
  response: TrademarkSearchResponse,
) => {
  if (
    response.query.mark !== query.term ||
    response.query.mode !== query.mode ||
    !Number.isInteger(response.totalResults) ||
    response.totalResults < 0 ||
    !Number.isInteger(response.totalPages) ||
    response.totalPages < 0 ||
    !Array.isArray(response.results) ||
    response.results.length !== response.totalResults ||
    !response.results.every(hasValidResultShape)
  ) {
    throw new SearchExecutionError(
      'INCONSISTENT_RESPONSE',
      `A resposta da consulta ${query.mode} "${query.term}" é incompatível com o contrato esperado.`,
    );
  }
};

const samePublicData = (
  current: ExecutedTrademarkResult,
  incoming: TrademarkSearchResult,
) =>
  current.priority === incoming.priority &&
  current.mark === incoming.mark &&
  current.status === incoming.status &&
  current.holder === incoming.holder &&
  current.class === incoming.class;

const addOccurrence = (
  uniqueByProcess: Map<string, ExecutedTrademarkResult>,
  result: TrademarkSearchResult,
  origin: TrademarkResultOrigin,
) => {
  const current = uniqueByProcess.get(result.processNumber);
  if (!current) {
    uniqueByProcess.set(result.processNumber, {
      ...result,
      origins: [{ ...origin }],
    });
    return;
  }

  if (!samePublicData(current, result)) {
    throw new SearchExecutionError(
      'CONFLICTING_PROCESS_DATA',
      `O processo ${result.processNumber} apareceu com dados públicos conflitantes.`,
    );
  }

  const identity = originIdentity(origin);
  if (!current.origins.some((item) => originIdentity(item) === identity)) {
    current.origins.push({ ...origin });
  }
};

export const executeTrademarkSearchPlan = async (
  plan: TrademarkSearchPlan,
  options: TrademarkSearchExecutionOptions,
): Promise<TrademarkSearchExecution> => {
  validatePlan(plan);

  let client;
  try {
    client = options.createClient();
    if (!client || typeof client.searchTrademark !== 'function') {
      throw new TypeError('A factory não retornou um cliente de busca válido.');
    }
  } catch (cause) {
    throw new SearchExecutionError(
      'CLIENT_CREATION_FAILED',
      'Não foi possível criar o cliente de busca do INPI.',
      { cause },
    );
  }

  const queryExecutions: TrademarkQueryExecution[] = [];
  const uniqueByProcess = new Map<string, ExecutedTrademarkResult>();
  let totalOccurrences = 0;

  for (const query of plan.queries) {
    let response: TrademarkSearchResponse;
    try {
      response = await client.searchTrademark({
        mark: query.term,
        mode: query.mode,
      });
    } catch (cause) {
      throw new SearchExecutionError(
        'QUERY_EXECUTION_FAILED',
        `Falha ao executar a consulta ${query.mode} "${query.term}".`,
        { cause },
      );
    }

    validateResponse(query, response);
    const results = response.results.map((result) => ({ ...result }));
    queryExecutions.push({
      query: { ...query },
      totalResults: response.totalResults,
      totalPages: response.totalPages,
      results,
    });
    totalOccurrences += results.length;

    const origin: TrademarkResultOrigin = { ...query };
    for (const result of results) {
      addOccurrence(uniqueByProcess, result, origin);
    }
  }

  const uniqueResults = [...uniqueByProcess.values()];
  return {
    plan,
    queries: queryExecutions,
    uniqueResults,
    statistics: {
      totalQueries: queryExecutions.length,
      totalOccurrences,
      totalUniqueResults: uniqueResults.length,
    },
  };
};
