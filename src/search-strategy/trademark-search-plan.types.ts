export type SearchQueryReason =
  | 'full-mark-exact'
  | 'full-mark-radical'
  | 'candidate-core';

export interface TrademarkSearchPlanQuery {
  term: string;
  mode: 'exact' | 'radical';
  reason: SearchQueryReason;
}

export interface TrademarkSearchPlan {
  originalMark: string;
  normalizedMark: string;
  queries: TrademarkSearchPlanQuery[];
}
