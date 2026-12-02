import type { TrademarkAnalysisEvidenceBundle } from './evidence.types.js';

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right, 'en'))
      .map(([key, child]) => [key, canonicalize(child)]),
  );
};

export const serializeTrademarkAnalysisEvidenceBundle = (
  bundle: TrademarkAnalysisEvidenceBundle,
): string => `${JSON.stringify(canonicalize(bundle), null, 2)}\n`;
