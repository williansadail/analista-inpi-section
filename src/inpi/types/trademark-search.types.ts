export type TrademarkSearchMode = 'exact' | 'radical';

export interface TrademarkSearchQuery {
  mark: string;
  mode: TrademarkSearchMode;
}

export interface TrademarkSearchResult {
  processNumber: string;
  priority: string;
  mark: string;
  status: string;
  holder: string;
  class: string;
}

export interface TrademarkSearchPage {
  query: TrademarkSearchQuery;
  totalResults: number;
  currentPage: number;
  totalPages: number;
  resultsOnPage: number;
  results: TrademarkSearchResult[];
}

export interface TrademarkSearchResponse {
  query: TrademarkSearchQuery;
  totalResults: number;
  totalPages: number;
  results: TrademarkSearchResult[];
}
