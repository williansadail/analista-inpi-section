export type InpiProcessParserErrorCode =
  | 'EMPTY_HTML'
  | 'PROCESS_NUMBER_NOT_FOUND'
  | 'MARK_NOT_FOUND'
  | 'INCOMPATIBLE_MAIN_BLOCK'
  | 'UNSUPPORTED_CLASSIFICATION_STRUCTURE'
  | 'INVALID_CLASSIFICATION_ROW'
  | 'INCOMPATIBLE_PETITIONS_TABLE'
  | 'UNEXPECTED_PETITION_ROW'
  | 'INCOMPATIBLE_PUBLICATIONS_TABLE'
  | 'UNEXPECTED_PUBLICATION_ROW';

export class InpiProcessParserError extends Error {
  public readonly code: InpiProcessParserErrorCode;

  public constructor(code: InpiProcessParserErrorCode, message: string) {
    super(message);
    this.name = 'InpiProcessParserError';
    this.code = code;
  }
}
