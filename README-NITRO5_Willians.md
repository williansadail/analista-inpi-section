# INPI Trademark Engine

## Referências do projeto

O [índice de referências](docs/referencias/README.md) reúne procedimentos,
manuais e checklists disponíveis para todas as seções do projeto. Consulte o
POP de pré-depósito pelo índice ao analisar a viabilidade ou preparar um pedido
de marca com a skill `analisar-registrar-marcas-inpi`.

## Executar no Docker

A interface e a CLI da skill possuem imagem e Compose próprios. Nesta máquina,
a configuração local reutiliza o arquivo de ambiente original autorizado,
sem copiar a chave para o projeto ou para a imagem.

```powershell
docker compose up --build -d --wait web
docker compose ps
docker compose run --rm cli --mark "DUOLINGO" --limit 1
docker compose run --rm cli --fixture --output artifacts/skill/demo-docker.json
```

Interface: [http://localhost:3000](http://localhost:3000).
Os dossiês da CLI são persistidos em `artifacts/skill` no host. Para encerrar
somente este projeto: `docker compose down`.

Para outra máquina, copiar `.env.example` para `.env` e apontar `INPI_ENV_FILE`
para o arquivo de ambiente já configurado. A CLI não recebe a chave da interface.
Leia [docs/docker.md](docs/docker.md) para configuração, testes e operação.

O motor BuscaWeb foi localizado e consolidado neste projeto em 05/11/2026.
A origem e os hashes dos 174 arquivos importados estão em
`docs/buscaweb-source-snapshot.json`; a pasta original foi preservada.
O `package.json` da origem declara `0.1.0`; o HEAD observado foi `4b2ecce`.
Esses dados identificam a origem, sem afirmar que os arquivos importados
correspondem a uma árvore Git limpa ou a um release publicado.

## Integração com a skill INPI

`src/skill-integration` conecta a coleta factual à skill
`analisar-registrar-marcas-inpi`. Exporta JSON com identificação de execução,
consultas, relocalizações, detalhes, horários, hashes e pendências das 14 etapas.
Usa o motor existente diretamente e dispensa provider de IA e chave de API.

```powershell
npm run skill:plan -- --mark "DUOLINGO" --limit 1
npm run skill:collect -- --fixture --output artifacts/skill/demo.json
npm run skill:collect -- --live --mark "DUOLINGO" --limit 1 --output artifacts/skill/caso.json
```

Sem `--live` ou `--fixture`, somente o plano é exibido, sem rede. O modo
`--fixture` reproduz SECTION com limite 1, usando HTML histórico e os parsers
reais. Um destino existente é rejeitado antes da coleta. A saída começa com
`review.status = pending-skill-review`; não emite conclusão de viabilidade.

O `npm run check` validou tipos, 707 testes unitários, 12 testes de navegador
e build nesta rodada. A reprodução offline gerou 27 processos e um detalhe.
A tentativa real não gerou dossiê; o diagnóstico de sessão encontrou
`ENOTFOUND busca.inpi.gov.br`, antes de qualquer resposta HTTP. A entrada pública
respondeu em outra leitura; isso não comprova o fluxo completo atual.

Leia [docs/integracao-skill-buscaweb.md](docs/integracao-skill-buscaweb.md) para
o inventário, contrato, comandos, limitações e continuidade da validação real.

Teste real posterior pelo Docker, em 05/11/2026: a busca exata de DUOLINGO
retornou 9 processos em uma página. A abertura do detalhe `907998089` terminou
em timeout de 30 segundos; o fluxo completo não foi aprovado e nenhum dossiê
padrão foi gerado. A skill revisou somente a evidência parcial de diagnóstico.
Ver [relatório do teste real](outputs/validacao-real-docker-inpi-20261105.html).

Laboratorio tecnico para validar a automacao de pesquisas de marcas no BuscaWeb do Instituto Nacional da Propriedade Industrial (INPI) e, futuramente, transformar os resultados observados em dados estruturados.

## Escopo atual

O projeto permanece como um laboratório técnico pequeno e verificável:

- Node.js e TypeScript;
- viabilidade de consultas HTTP diretas ao BuscaWeb comprovada experimentalmente;
- parser isolado para resultados de marcas, protegido por testes offline;
- Playwright reservado para investigação, diagnóstico e validação do contrato real;
- Vitest para testes unitarios;
- teste de fumaca local do Chromium, sem acesso a serviços externos;
- configuracoes de compilacao, testes e Git.

O cliente HTTP, a análise assistida, a Application Layer, o Composition Root e
a interface web local estão implementados. A interface não possui banco,
autenticação, persistência de resultados, Redis, BullMQ ou exposição pública.
Docker foi acrescentado para executar a interface e a CLI existentes.

## Requisitos

- Node.js 20 ou superior;
- npm;
- Git.

## Instalacao

```bash
npm install
npx playwright install chromium
```

## Comandos

```bash
npm run typecheck   # valida os tipos
npm test            # executa os testes unitarios
npm run app:dev     # compila e inicia a interface web local
npm run app:start   # inicia a interface usando o build existente
npm run test:integration:inpi # teste real do INPI; ignorado sem opt-in
npm run test:e2e    # executa o teste de fumaca do Playwright
npm run build       # gera os arquivos JavaScript em dist/
npm run check       # executa todas as validacoes acima
```

## Interface web local

A interface interna usa um servidor HTTP nativo do Node e arquivos estáticos,
sem framework frontend, banco ou autenticação. Configure `OPENAI_API_KEY` e,
opcionalmente, `OPENAI_MODEL` no arquivo ignorado `.env.local`, execute
`npm run app:dev` e abra `http://127.0.0.1:3000`.

A chave permanece no processo servidor e nunca é enviada ao browser. Os testes
da interface usam uma aplicação fake, não carregam `.env.local` e não acessam
INPI ou OpenAI. Consulte [docs/local-ui.md](docs/local-ui.md) para arquitetura,
segurança e limitações.

O teste controlado de integração com a OpenAI também é opt-in e não participa
de `npm run check`. Ele usa contexto inteiramente sintético e faz no máximo uma
chamada real à Responses API com `gpt-5.6-terra`. Após autorização explícita,
o comando PowerShell é:

```powershell
$env:RUN_OPENAI_INTEGRATION_TESTS='true'; node --env-file=.env.local ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.ts tests/integration/openai/openai-analysis-provider.integration.test.ts
```

`OPENAI_API_KEY` deve ser fornecida externamente; o comando acima carrega o
arquivo ignorado `.env.local`. O teste não registra credencial, prompt,
contexto ou resposta completa e não persiste a saída real.

Uma execução real explicitamente autorizada com `gpt-5.6-terra` foi aprovada e
comprovou o fluxo Structured Outputs → parser JSON estrito → runtime validator,
com `outputSchemaVersion: 1.0`. A execução realizou exatamente uma chamada,
com `maxRetries: 0`, `store: false` e `stream: false`. Os metadados seguros de
response ID, modelo efetivo e usage foram capturados em memória pelo teste, mas
não apareceram no output do reporter do Vitest nessa primeira execução
bem-sucedida. Nenhuma nova chamada foi feita para recuperá-los.

A composição ponta a ponta entre dados reais do INPI e análise real OpenAI tem
um teste separado, desabilitado por padrão. Ele usa `DUOLINGO`,
`enrichmentLimit: 1`, contexto sanitizado com limites explícitos e no máximo uma
chamada OpenAI. Uma execução real explicitamente autorizada foi aprovada e
validou o backend completo: INPI → contexto sanitizado → prompt versionado →
OpenAI → parser JSON estrito → runtime validator. O comando PowerShell opt-in é:

```powershell
$env:RUN_FULL_ANALYSIS_INTEGRATION_TESTS='true'; node --env-file=.env.local ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.ts tests/integration/trademark-analysis/real-trademark-analysis.integration.test.ts
```

O teste não pertence a `npm run check`, não possui retry ou fallback, não
persiste resposta e não faz assertions sobre conclusão ou risco jurídico. O
modelo efetivo e o usage foram observados com sucesso; totais e processos
retornados pelo INPI são dados dinâmicos e não constituem contrato permanente.

## Cliente HTTP

O mecanismo operacional utiliza HTTP direto. Playwright permanece reservado para diagnóstico e validação do contrato real do BuscaWeb.

```ts
import { InpiHttpClient } from './src/inpi/index.js';

const client = new InpiHttpClient();
const result = await client.searchTrademark({
  mark: 'SECTION',
  mode: 'radical',
});

const detail = await client.getTrademarkProcess(result.results[0]);
```

O cliente suporta as modalidades `radical` e `exact`, ambas validadas em consultas controladas com Playwright e HTTP direto.

`searchTrademark` percorre todas as páginas sequencialmente na mesma sessão e retorna todos os processos em `results`, na ordem apresentada pelo INPI. `totalResults` contém o total informado pelo sistema e `totalPages` registra quantas páginas foram necessárias. Qualquer página ausente, metadado divergente, processo duplicado ou quantidade final incompatível gera erro; resultados inconsistentes não são deduplicados silenciosamente.

A resposta pública consolidada contém somente `query`, `totalResults`, `totalPages` e `results`. Uma mesma instância de `InpiHttpClient` executa somente uma operação dependente de sessão por vez, pois pesquisa, paginação e detalhe compartilham o estado da sessão anônima no BuscaWeb. Uma tentativa concorrente é rejeitada antes de iniciar HTTP incompatível.

Os detalhes só podem ser solicitados a partir do próprio objeto de resultado da
pesquisa ativa da mesma instância. O cliente mantém internamente o vínculo com a
sessão e com o identificador opaco do INPI; esse identificador não integra o
contrato público. Uma nova pesquisa invalida os resultados anteriores para fins
de detalhe.

Downloads, certificados, inteiro teor, documentos e funcionalidades protegidas
por reCAPTCHA não fazem parte do escopo atual.

Para pesquisas independentes concorrentes, utilize instâncias independentes; a
futura camada de orquestração será responsável por esse isolamento. Resultados
copiados, fabricados, serializados ou recuperados posteriormente não carregam o
contexto interno necessário para `getTrademarkProcess`; quando a sessão ou a
pesquisa não estiver mais ativa, será necessária uma nova busca.

O teste de integração real é desabilitado por padrão, não participa de `npm run check` e executa uma única consulta Radical completa por `SECTION`, incluindo todas as páginas disponíveis, seguida da abertura de um único detalhe. Para habilitá-lo manualmente no PowerShell:

```powershell
$env:RUN_INPI_INTEGRATION_TESTS='true'; npm run test:integration:inpi
```

Em shells POSIX:

```bash
RUN_INPI_INTEGRATION_TESTS=true npm run test:integration:inpi
```

## Estrutura

```text
src/                codigo da aplicacao
src/inpi/parsers/   parsers puros, sem HTTP ou navegador
src/inpi/types/     contratos de dados observados
tests/fixtures/     respostas sanitizadas para testes offline
tests/unit/         testes unitarios com Vitest
tests/e2e/          testes de navegador com Playwright
scripts/investigation/ experimentos tecnicos preservados
playwright.config.ts
vitest.config.ts
tsconfig.json
tsconfig.build.json
```

## Estado da versão

A versão `0.2.0` consolida o motor HTTP de consulta e detalhes de marcas. Os testes unitários e fixtures são offline; somente o teste de integração explicitamente habilitado acessa o INPI. Qualquer nova investigação deve permanecer isolada e ser autorizada separadamente.
