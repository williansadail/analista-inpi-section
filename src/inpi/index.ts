export { InpiHttpClient } from './http/inpi-http.client.js';
export { InpiHttpError } from './errors/inpi-http.error.js';
export type { InpiHttpErrorCode } from './errors/inpi-http.error.js';
export { InpiParserError } from './errors/inpi-parser.error.js';
export type { InpiParserErrorCode } from './errors/inpi-parser.error.js';
export { InpiProcessParserError } from './errors/inpi-process-parser.error.js';
export type { InpiProcessParserErrorCode } from './errors/inpi-process-parser.error.js';
export { parseTrademarkProcessHtml } from './parsers/trademark-process.parser.js';
export type {
  TrademarkClass,
  TrademarkPetition,
  TrademarkProcessDetail,
  TrademarkPublication,
} from './types/trademark-process.types.js';
export type {
  TrademarkSearchMode,
  TrademarkSearchPage,
  TrademarkSearchQuery,
  TrademarkSearchResponse,
  TrademarkSearchResult,
} from './types/trademark-search.types.js';
