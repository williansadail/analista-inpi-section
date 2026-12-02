import type { TrademarkAnalysisApplication } from '../composition/composition.types.js';

export interface LocalUiLogEvent {
  category: 'input' | 'external' | 'internal';
  code: string;
}

export interface LocalUiLogger {
  error(event: LocalUiLogEvent): void;
}

export interface CreateLocalUiServerOptions {
  application: TrademarkAnalysisApplication;
  assetsDirectory?: string;
  logger?: LocalUiLogger;
}
