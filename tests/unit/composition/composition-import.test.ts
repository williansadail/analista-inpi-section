import { describe, expect, it, vi } from 'vitest';

describe('composition imports', () => {
  it('importa o barrel da composição sem rede ou execução', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const module = await import('../../../src/composition/index.js');
      expect(module.createTrademarkAnalysisApplication).toBeTypeOf('function');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('importa o barrel raiz sem ler chave ou iniciar efeitos externos', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const previousKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      const module = await import('../../../src/index.js');
      expect(module.createTrademarkAnalysisApplication).toBeTypeOf('function');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(process.env.OPENAI_API_KEY).toBeUndefined();
    } finally {
      if (previousKey === undefined) {
        delete process.env.OPENAI_API_KEY;
      } else {
        process.env.OPENAI_API_KEY = previousKey;
      }
      vi.unstubAllGlobals();
    }
  });
});
