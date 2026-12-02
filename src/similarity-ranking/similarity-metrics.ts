import type {
  NormalizedTrademarkName,
  TrademarkSimilarityMetrics,
} from './similarity-ranking.types.js';

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const roundedMetric = (value: number) => Number(clamp(value).toFixed(6));

export const levenshteinDistance = (left: string, right: string) => {
  const leftCharacters = [...left];
  const rightCharacters = [...right];
  let previous = rightCharacters.map((_, index) => index + 1);
  previous.unshift(0);

  for (let leftIndex = 0; leftIndex < leftCharacters.length; leftIndex += 1) {
    const current = [leftIndex + 1];
    for (
      let rightIndex = 0;
      rightIndex < rightCharacters.length;
      rightIndex += 1
    ) {
      const substitutionCost =
        leftCharacters[leftIndex] === rightCharacters[rightIndex] ? 0 : 1;
      current.push(
        Math.min(
          (previous[rightIndex + 1] ?? 0) + 1,
          (current[rightIndex] ?? 0) + 1,
          (previous[rightIndex] ?? 0) + substitutionCost,
        ),
      );
    }
    previous = current;
  }

  return previous[rightCharacters.length] ?? 0;
};

export const levenshteinSimilarity = (left: string, right: string) => {
  const maximumLength = Math.max([...left].length, [...right].length);
  if (maximumLength === 0) {
    return 1;
  }
  return roundedMetric(
    1 - levenshteinDistance(left, right) / maximumLength,
  );
};

export const jaroWinklerSimilarity = (left: string, right: string) => {
  if (left === right) {
    return 1;
  }
  const leftCharacters = [...left];
  const rightCharacters = [...right];
  if (leftCharacters.length === 0 || rightCharacters.length === 0) {
    return 0;
  }

  const matchDistance = Math.max(
    Math.floor(Math.max(leftCharacters.length, rightCharacters.length) / 2) -
      1,
    0,
  );
  const leftMatches = new Array<boolean>(leftCharacters.length).fill(false);
  const rightMatches = new Array<boolean>(rightCharacters.length).fill(false);
  let matches = 0;

  for (let leftIndex = 0; leftIndex < leftCharacters.length; leftIndex += 1) {
    const start = Math.max(0, leftIndex - matchDistance);
    const end = Math.min(
      leftIndex + matchDistance + 1,
      rightCharacters.length,
    );
    for (let rightIndex = start; rightIndex < end; rightIndex += 1) {
      if (
        rightMatches[rightIndex] ||
        leftCharacters[leftIndex] !== rightCharacters[rightIndex]
      ) {
        continue;
      }
      leftMatches[leftIndex] = true;
      rightMatches[rightIndex] = true;
      matches += 1;
      break;
    }
  }

  if (matches === 0) {
    return 0;
  }

  const matchedLeft = leftCharacters.filter((_, index) => leftMatches[index]);
  const matchedRight = rightCharacters.filter(
    (_, index) => rightMatches[index],
  );
  let transpositions = 0;
  for (let index = 0; index < matchedLeft.length; index += 1) {
    if (matchedLeft[index] !== matchedRight[index]) {
      transpositions += 1;
    }
  }

  const jaro =
    (matches / leftCharacters.length +
      matches / rightCharacters.length +
      (matches - transpositions / 2) / matches) /
    3;
  let prefixLength = 0;
  while (
    prefixLength < 4 &&
    prefixLength < leftCharacters.length &&
    prefixLength < rightCharacters.length &&
    leftCharacters[prefixLength] === rightCharacters[prefixLength]
  ) {
    prefixLength += 1;
  }

  const winkler =
    jaro > 0.7 ? jaro + prefixLength * 0.1 * (1 - jaro) : jaro;
  return roundedMetric(winkler);
};

export const tokenSimilarity = (
  leftTokens: readonly string[],
  rightTokens: readonly string[],
) => {
  const left = new Set(leftTokens);
  const right = new Set(rightTokens);
  const union = new Set([...left, ...right]);
  if (union.size === 0) {
    return 1;
  }
  const intersectionSize = [...left].filter((token) => right.has(token)).length;
  return roundedMetric(intersectionSize / union.size);
};

export const containmentSimilarity = (
  leftTokens: readonly string[],
  rightTokens: readonly string[],
) => {
  const left = new Set(leftTokens);
  const right = new Set(rightTokens);
  const leftLength = [...left].reduce((sum, token) => sum + [...token].length, 0);
  const rightLength = [...right].reduce(
    (sum, token) => sum + [...token].length,
    0,
  );
  const minimumLength = Math.min(leftLength, rightLength);
  if (minimumLength === 0) {
    return leftLength === rightLength ? 1 : 0;
  }
  const sharedLength = [...left]
    .filter((token) => right.has(token))
    .reduce((sum, token) => sum + [...token].length, 0);
  return roundedMetric(sharedLength / minimumLength);
};

const maximumAssignmentWeight = (weights: readonly (readonly number[])[]) => {
  const size = weights.length;
  const rowPotential = new Array<number>(size + 1).fill(0);
  const columnPotential = new Array<number>(size + 1).fill(0);
  const rowMatchedByColumn = new Array<number>(size + 1).fill(0);
  const previousColumn = new Array<number>(size + 1).fill(0);

  for (let row = 1; row <= size; row += 1) {
    rowMatchedByColumn[0] = row;
    let currentColumn = 0;
    const minimumReducedCost = new Array<number>(size + 1).fill(
      Number.POSITIVE_INFINITY,
    );
    const usedColumns = new Array<boolean>(size + 1).fill(false);

    do {
      usedColumns[currentColumn] = true;
      const currentRow = rowMatchedByColumn[currentColumn] ?? 0;
      let delta = Number.POSITIVE_INFINITY;
      let nextColumn = 0;

      for (let column = 1; column <= size; column += 1) {
        if (usedColumns[column]) {
          continue;
        }
        const weight = weights[currentRow - 1]?.[column - 1] ?? 0;
        const reducedCost =
          1 -
          weight -
          (rowPotential[currentRow] ?? 0) -
          (columnPotential[column] ?? 0);
        if (reducedCost < (minimumReducedCost[column] ?? 0)) {
          minimumReducedCost[column] = reducedCost;
          previousColumn[column] = currentColumn;
        }
        if ((minimumReducedCost[column] ?? 0) < delta) {
          delta = minimumReducedCost[column] ?? 0;
          nextColumn = column;
        }
      }

      for (let column = 0; column <= size; column += 1) {
        if (usedColumns[column]) {
          const matchedRow = rowMatchedByColumn[column] ?? 0;
          rowPotential[matchedRow] =
            (rowPotential[matchedRow] ?? 0) + delta;
          columnPotential[column] =
            (columnPotential[column] ?? 0) - delta;
        } else {
          minimumReducedCost[column] =
            (minimumReducedCost[column] ?? 0) - delta;
        }
      }
      currentColumn = nextColumn;
    } while ((rowMatchedByColumn[currentColumn] ?? 0) !== 0);

    do {
      const nextColumn = previousColumn[currentColumn] ?? 0;
      rowMatchedByColumn[currentColumn] =
        rowMatchedByColumn[nextColumn] ?? 0;
      currentColumn = nextColumn;
    } while (currentColumn !== 0);
  }

  let totalWeight = 0;
  for (let column = 1; column <= size; column += 1) {
    const row = rowMatchedByColumn[column] ?? 0;
    totalWeight += weights[row - 1]?.[column - 1] ?? 0;
  }
  return totalWeight;
};

export const tokenCoverageSimilarity = (
  leftTokens: readonly string[],
  rightTokens: readonly string[],
) => {
  const size = Math.max(leftTokens.length, rightTokens.length);
  if (size === 0) {
    return 1;
  }
  if (leftTokens.length === 0 || rightTokens.length === 0) {
    return 0;
  }

  const weights = Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => {
      const leftToken = leftTokens[row];
      const rightToken = rightTokens[column];
      return leftToken === undefined || rightToken === undefined
        ? 0
        : levenshteinSimilarity(leftToken, rightToken);
    }),
  );

  return roundedMetric(maximumAssignmentWeight(weights) / size);
};

export const calculateTrademarkSimilarityMetrics = (
  target: NormalizedTrademarkName,
  candidate: NormalizedTrademarkName,
): TrademarkSimilarityMetrics => ({
  exactMatch: target.conservative === candidate.conservative,
  normalizedExactMatch: target.compact === candidate.compact,
  containment: containmentSimilarity(target.tokens, candidate.tokens),
  editSimilarity: levenshteinSimilarity(target.comparable, candidate.comparable),
  jaroWinkler: jaroWinklerSimilarity(target.comparable, candidate.comparable),
  tokenSimilarity: tokenSimilarity(target.tokens, candidate.tokens),
});
