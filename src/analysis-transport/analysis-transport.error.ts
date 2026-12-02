import type { AnalysisTransportErrorCode } from './analysis-transport.types.js';

export class AnalysisTransportError extends Error {
  public readonly code: AnalysisTransportErrorCode;

  public constructor(
    code: AnalysisTransportErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AnalysisTransportError';
    this.code = code;
  }
}
