export const projectStatus = {
  name: 'inpi-trademark-engine',
  stage: 'experimental-http-client',
  inpiAutomationImplemented: true,
} as const;

export * from './application/index.js';
export * from './analysis-context/index.js';
export * from './analysis-output/index.js';
export * from './analysis-prompt/index.js';
export * from './analysis-provider/index.js';
export * from './analysis-transport/index.js';
export * from './candidate-enrichment/index.js';
export * from './composition/index.js';
export * from './evidence/index.js';
export * from './inpi/index.js';
export * from './search-execution/index.js';
export * from './search-strategy/index.js';
export * from './similarity-ranking/index.js';
export * from './technical-interpretation/index.js';
export * from './trademark-analysis/index.js';
export * from './skill-integration/index.js';
