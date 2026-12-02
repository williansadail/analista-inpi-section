import { SearchStrategyError } from './search-strategy.error.js';
import type {
  SearchQueryReason,
  TrademarkSearchPlan,
  TrademarkSearchPlanQuery,
} from './trademark-search-plan.types.js';

const STOPWORDS = new Set([
  'DE',
  'DA',
  'DO',
  'DAS',
  'DOS',
  'E',
  'A',
  'O',
  'THE',
  'OF',
  'AND',
]);

const MINIMUM_CANDIDATE_CHARACTERS = 3;
const MAXIMUM_CANDIDATE_TOKENS = 5;
const USEFUL_CHARACTER = /[\p{L}\p{N}]/u;

const normalizeMark = (mark: string) =>
  mark.replace(/\s+/gu, ' ').trim().toLocaleUpperCase('pt-BR');

const usefulCharacterCount = (token: string) =>
  [...token].filter((character) => USEFUL_CHARACTER.test(character)).length;

export const createTrademarkSearchPlan = (
  mark: string,
): TrademarkSearchPlan => {
  if (typeof mark !== 'string') {
    throw new SearchStrategyError(
      'INVALID_MARK',
      'A marca deve ser informada como texto.',
    );
  }

  const normalizedMark = normalizeMark(mark);
  if (!normalizedMark || !USEFUL_CHARACTER.test(normalizedMark)) {
    throw new SearchStrategyError(
      'INVALID_MARK',
      'A marca deve conter ao menos uma letra ou número.',
    );
  }

  const queries: TrademarkSearchPlanQuery[] = [];
  const queryIdentities = new Set<string>();
  const addQuery = (
    term: string,
    mode: TrademarkSearchPlanQuery['mode'],
    reason: SearchQueryReason,
  ) => {
    const identity = `${mode}\u0000${term}`;
    if (queryIdentities.has(identity)) {
      return;
    }
    queryIdentities.add(identity);
    queries.push({ term, mode, reason });
  };

  addQuery(normalizedMark, 'exact', 'full-mark-exact');
  addQuery(normalizedMark, 'radical', 'full-mark-radical');

  const candidateTokens = new Set<string>();
  for (const token of normalizedMark.split(' ')) {
    if (
      STOPWORDS.has(token) ||
      usefulCharacterCount(token) < MINIMUM_CANDIDATE_CHARACTERS
    ) {
      continue;
    }
    candidateTokens.add(token);
    if (candidateTokens.size >= MAXIMUM_CANDIDATE_TOKENS) {
      break;
    }
  }

  for (const token of candidateTokens) {
    addQuery(token, 'radical', 'candidate-core');
  }

  return {
    originalMark: mark,
    normalizedMark,
    queries,
  };
};
