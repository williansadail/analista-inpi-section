import { createHash } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { InpiHttpClient } from '../inpi/http/inpi-http.client.js';
import { createTrademarkSearchPlan } from '../search-strategy/create-trademark-search-plan.js';
import { collectSkillDossier, normalizeSkillCollectionInput, SkillIntegrationError } from './collect-skill-dossier.js';
import { createOfflineFixtureClientFactory } from './offline-fixture-client.js';

export const skillFailureCodes = (error: unknown): string[] => {
  const codes: string[] = [];
  let current = error;
  for (let depth = 0; current && typeof current === 'object' && depth < 8; depth += 1) {
    if ('code' in current && typeof current.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/u.test(current.code)) {
      codes.push(current.code);
    }
    current = 'cause' in current ? current.cause : undefined;
  }
  return codes.length ? codes : ['COLLECTION_FAILED'];
};

export const parseSkillCliArguments = (args: string[]) => {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (['--live', '--fixture', '--help'].includes(arg)) {
      if (flags.has(arg)) throw new SkillIntegrationError('INVALID_ARGUMENTS', `Opção repetida: ${arg}`);
      flags.add(arg);
    } else if (['--mark', '--business', '--limit', '--output'].includes(arg)) {
      const value = args[++index];
      if (values.has(arg) || !value || value.startsWith('--')) {
        throw new SkillIntegrationError('INVALID_ARGUMENTS', `Valor ausente ou repetido para ${arg}`);
      }
      values.set(arg, value);
    } else {
      throw new SkillIntegrationError('INVALID_ARGUMENTS', `Opção desconhecida: ${arg}`);
    }
  }
  if (flags.has('--live') && flags.has('--fixture')) {
    throw new SkillIntegrationError('INVALID_ARGUMENTS', 'Escolha coleta real ou reprodução offline.');
  }
  if (flags.has('--help')) {
    throw new SkillIntegrationError('INVALID_ARGUMENTS', 'Use --help isoladamente.');
  }
  const mode = flags.has('--live') ? 'live' : flags.has('--fixture') ? 'fixture' : 'plan';
  const subject = normalizeSkillCollectionInput({
    mark: values.get('--mark') ?? (mode === 'fixture' ? 'SECTION' : ''),
    ...(values.has('--business') ? { businessDescription: values.get('--business')! } : {}),
    enrichmentLimit: values.has('--limit') ? Number(values.get('--limit')) : 1,
  });
  // Validate the complete plan before any output reservation or network access.
  const plan = createTrademarkSearchPlan(subject.mark);
  if (mode === 'fixture' && (plan.normalizedMark !== 'SECTION' || subject.enrichmentLimit !== 1)) {
    throw new SkillIntegrationError('INVALID_FIXTURE_CASE', 'O replay disponível usa SECTION e limite 1.');
  }
  if (mode !== 'plan' && !values.get('--output')?.trim()) {
    throw new SkillIntegrationError('OUTPUT_REQUIRED', 'Informe --output para preservar a coleta.');
  }
  if (mode === 'plan' && values.has('--output')) {
    throw new SkillIntegrationError('INVALID_ARGUMENTS', '--output exige --live ou --fixture.');
  }
  return { mode, subject, plan, output: values.get('--output') };
};

export const runSkillCli = async (args: string[]) => {
  if (args.length === 0 || (args.length === 1 && args[0] === '--help')) {
    console.info('BuscaWeb → skill INPI\n' +
      'Plano sem rede: --mark "MARCA" [--limit 1] [--business "ATIVIDADE"]\n' +
      'Replay offline: --fixture --output artifacts/skill/demo.json\n' +
      'Coleta real: --live --mark "MARCA" --limit 1 --output artifacts/skill/caso.json');
    return;
  }
  const options = parseSkillCliArguments(args);
  if (options.mode === 'plan') {
    console.info(JSON.stringify({
      mode: 'plan-only', networkRequests: 0,
      subject: options.subject, plan: options.plan,
      maximumRelocationSearches: options.subject.enrichmentLimit * options.plan.queries.length,
      maximumDetailRequests: options.subject.enrichmentLimit,
      warning: 'Estimativa de operações lógicas; páginas e etapas de sessão acrescentam requisições HTTP.',
    }, null, 2));
    return;
  }
  const output = resolve(options.output!);
  await mkdir(dirname(output), { recursive: true });
  // Fail before collection if the output already exists. Never overwrite evidence.
  const file = await open(output, 'wx');
  let written = false;
  try {
    const snapshotBytes = await readFile(new URL('../../docs/buscaweb-source-snapshot.json', import.meta.url));
    const packageJson = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    const dossier = await collectSkillDossier(options.subject, {
      createClient: options.mode === 'fixture'
        ? await createOfflineFixtureClientFactory()
        : () => new InpiHttpClient({ transport: (url, init) => fetch(url, {
          ...init, signal: AbortSignal.timeout(30_000),
        }) }),
      source: options.mode === 'fixture' ? 'offline-fixture' : 'live-inpi',
      engine: {
        packageVersion: packageJson.version,
        sourceSnapshotSha256: createHash('sha256').update(snapshotBytes).digest('hex'),
      },
    });
    await file.writeFile(`${JSON.stringify(dossier, null, 2)}\n`, 'utf8');
    written = true;
    console.info(JSON.stringify({
      output, runId: dossier.run.id, source: dossier.run.source,
      searches: dossier.collection.searches.length,
      uniqueProcesses: dossier.evidence.statistics.uniqueProcesses,
      details: dossier.collection.details.length,
      review: dossier.review.status,
    }, null, 2));
  } finally {
    await file.close();
    if (!written) await unlink(output);
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runSkillCli(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`[skill-inpi] ${skillFailureCodes(error).join(' > ')}: coleta não concluída.`);
    process.exitCode = 1;
  });
}
