import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { parseSkillCliArguments, runSkillCli, skillFailureCodes } from '../../../src/skill-integration/skill-cli.js';

describe('skill export CLI', () => {
  it('reports safe nested network codes without leaking messages, URLs or credentials', () => {
    const failure = { code: 'QUERY_EXECUTION_FAILED', message: 'SECRET', cause: {
      code: 'NETWORK_ERROR', cause: { code: 'ENOTFOUND', message: 'SENSITIVE' },
    } };
    expect(skillFailureCodes(failure)).toEqual(['QUERY_EXECUTION_FAILED', 'NETWORK_ERROR', 'ENOTFOUND']);
    expect(skillFailureCodes({ code: 'https://secret.example/token' })).toEqual(['COLLECTION_FAILED']);
  });
  it('defaults to a plan without calling any external service', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network'));
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      await runSkillCli(['--mark', 'SECTION']);
      const plan = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(plan).toMatchObject({ mode: 'plan-only', networkRequests: 0, maximumDetailRequests: 1 });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { log.mockRestore(); fetchSpy.mockRestore(); }
  });

  it.each([
    ['--live', '--fixture', '--mark', 'SECTION'],
    ['--live', '--mark', 'SECTION'],
    ['--live', '--mark', 'SECTION', '--limit', '4', '--output', 'x'],
    ['--fixture', '--limit', '2', '--output', 'x'],
    ['--fixture', '--mark', 'OTHER', '--output', 'x'],
    ['--live', '--mark', 'SECTION', '--output'],
    ['--mark', 'SECTION', '--mark', 'OTHER'],
    ['--mark', 'SECTION', '--mode', 'fonetica'],
    ['--help', '--live', '--mark', 'SECTION', '--output', 'x'],
  ])('rejects unsupported or incomplete options before collecting: %j', (...args) => {
    expect(() => parseSkillCliArguments(args)).toThrow();
  });

  it('persists the offline dossier and refuses to overwrite an existing output before any HTTP', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'inpi-skill-cli-'));
    const file = join(directory, 'dossier.json');
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network'));
    try {
      await runSkillCli(['--fixture', '--output', file]);
      const content = await readFile(file, 'utf8');
      expect(JSON.parse(content)).toMatchObject({ run: { source: 'offline-fixture' } });
      await expect(runSkillCli(['--live', '--mark', 'SECTION', '--output', file])).rejects.toMatchObject({ code: 'EEXIST' });
      expect(await readFile(file, 'utf8')).toBe(content);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      log.mockRestore(); fetchSpy.mockRestore(); await rm(directory, { recursive: true, force: true });
    }
  });

  it('removes its reserved output on failed collection', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'inpi-skill-failure-'));
    const file = join(directory, 'failed.json');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Offline test'));
    try {
      await expect(runSkillCli(['--live', '--mark', 'SECTION', '--output', file])).rejects.toThrow();
      await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
      // An unrelated existing file is preserved.
      await writeFile(file, 'previous');
      await expect(runSkillCli(['--fixture', '--output', file])).rejects.toMatchObject({ code: 'EEXIST' });
      expect(await readFile(file, 'utf8')).toBe('previous');
    } finally { fetchSpy.mockRestore(); await rm(directory, { recursive: true, force: true }); }
  });
});
