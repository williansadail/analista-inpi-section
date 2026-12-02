export type InpiParserErrorCode =
  | 'EMPTY_HTML'
  | 'RESULT_SUMMARY_NOT_FOUND'
  | 'PAGINATION_NOT_FOUND'
  | 'RESULT_TABLE_NOT_FOUND'
  | 'RESULT_DETAIL_LINK_NOT_FOUND'
  | 'INCOMPATIBLE_RESULT_TABLE'
  | 'UNEXPECTED_RESULT_ROW'
  | 'QUERY_MISMATCH';

export class InpiParserError extends Error {
  public readonly code: InpiParserErrorCode;

  public constructor(code: InpiParserErrorCode, message: string) {
    super(message);
    this.name = 'InpiParserError';
    this.code = code;
  }
}
