import { describe, expect, it } from 'vitest';

import { projectStatus } from '../../src/index.js';

describe('project setup', () => {
  it('reports the experimental HTTP client stage', () => {
    expect(projectStatus).toMatchObject({
      stage: 'experimental-http-client',
      inpiAutomationImplemented: true,
    });
  });
});
