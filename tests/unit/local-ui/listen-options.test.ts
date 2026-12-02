import { describe, expect, it } from 'vitest';

import { loadLocalUiListenOptions } from '../../../src/local-ui/start-local-ui.js';

describe('interface listen options', () => {
  it('preserves loopback binding without container configuration', () => {
    expect(loadLocalUiListenOptions({})).toEqual({ host: '127.0.0.1', port: 3000 });
  });

  it('supports binding inside Docker and an explicit port', () => {
    expect(loadLocalUiListenOptions({ HOST: '0.0.0.0', PORT: '3100' })).toEqual({ host: '0.0.0.0', port: 3100 });
  });

  it.each(['0', '-1', '65536', '3000x', '', '3.5'])('rejects invalid port %s', (PORT) => {
    expect(() => loadLocalUiListenOptions({ PORT })).toThrow();
  });

  it('rejects an unsupported listen address before startup', () => {
    expect(() => loadLocalUiListenOptions({ HOST: 'example.com' })).toThrow();
  });
});
