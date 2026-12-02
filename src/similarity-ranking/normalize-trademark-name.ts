import { SimilarityRankingError } from './similarity-ranking.error.js';
import type { NormalizedTrademarkName } from './similarity-ranking.types.js';

const normalizeWhitespace = (value: string) =>
  value.replace(/\s+/gu, ' ').trim();

const removeDiacritics = (value: string) =>
  value.normalize('NFD').replace(/\p{M}+/gu, '').normalize('NFC');

export const normalizeTrademarkName = (
  value: string,
): NormalizedTrademarkName => {
  if (typeof value !== 'string') {
    throw new SimilarityRankingError(
      'INVALID_TRADEMARK_NAME',
      'O nome da marca deve ser informado como texto.',
    );
  }

  const conservative = normalizeWhitespace(
    value.toLocaleUpperCase('pt-BR'),
  );
  const comparableWithAccents = normalizeWhitespace(
    conservative.replace(/[^\p{L}\p{N}]+/gu, ' '),
  );
  const comparable = removeDiacritics(comparableWithAccents);
  if (!comparable || !/[\p{L}\p{N}]/u.test(comparable)) {
    throw new SimilarityRankingError(
      'INVALID_TRADEMARK_NAME',
      'O nome da marca deve conter ao menos uma letra ou número.',
    );
  }

  return {
    conservative,
    comparableWithAccents,
    comparable,
    compact: comparable.replace(/\s+/gu, ''),
    tokens: comparable.split(' '),
  };
};
