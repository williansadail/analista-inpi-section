# Integração com o motor BuscaWeb

## Localizar e executar

Nesta instalação, a raiz de trabalho é
`D:\OneDrive\Documentos\ChatGPT\Sistema Análise Viabilidade Registro INPI`.
Confirmar `package.json`, `src/skill-integration`,
`docs/integracao-skill-buscaweb.md` e `docs/buscaweb-source-snapshot.json` antes de
afirmar estado do código. Se o projeto tiver sido movido, localizar sua raiz;
não presumir que o diretório atual da conversa contém o motor.

O adaptador usa o cliente HTTP existente, sem provider de IA ou chave de API.
Com a imagem Docker do projeto construída, preferir a CLI em contêiner:

```powershell
docker compose run --rm cli --mark "MARCA" --limit 1
docker compose run --rm cli --fixture --output artifacts/skill/demo-docker.json
docker compose run --rm cli --live --mark "MARCA" --limit 1 --output artifacts/skill/caso-docker.json
```

O Compose deve ser executado na raiz do projeto. `artifacts/skill` é compartilhado
com o host e a CLI não recebe a credencial da interface. Consultar `docs/docker.md`
para iniciar a imagem. A skill pessoal continua instalada no host; o contêiner
executa a coleta e a skill interpreta o dossiê persistido.

Na raiz do projeto, os comandos são:

```powershell
npm run skill:plan -- --mark "MARCA" --limit 1
npm run skill:collect -- --fixture --output artifacts/skill/demo.json
npm run skill:collect -- --live --mark "MARCA" --limit 1 --business "ATIVIDADES INFORMADAS" --output artifacts/skill/caso.json
```

Sem `--live` ou `--fixture`, somente o plano é exibido e nenhuma consulta ocorre.
O replay usa SECTION e um detalhe histórico; não substitui busca atual. A saída
deve ser nova: o CLI rejeita arquivo existente antes de consultar o INPI. Uma
falha não deixa dossiê parcial e não autoriza reutilizar evidência antiga como
resultado atual.

Começar com limite 1. O máximo é 3 detalhes e isso não limita o número de
resultados/páginas das buscas. O plano pode conter até sete consultas, acrescidas
de relocalizações e etapas de sessão. Escolher a coleta proporcional ao pedido,
preservar a execução sequencial e interromper em falha ou proteção de acesso.
Não repetir automaticamente nem alterar infraestrutura para concluir consulta.
Respeitar o escopo e a autorização já dados na conversa; não pedir confirmação
genérica para atos de consulta já autorizados.

## Consumir o dossiê 1.0

1. Conferir `schemaVersion: 1.0`, skill correta, `run.id`, fonte, horários e
   `subject`. Se `run.source` for `offline-fixture`, declarar reprodução histórica.
2. Ler `evidence.statistics`, `coverage`, `review.pending` e `limitations` antes
   de examinar candidatos. `undetailedProcesses` mostra processos que ainda não
   tiveram detalhe aberto; o ranking nominativo não decide sua relevância jurídica.
3. Usar `collection.searches` para consultas realmente executadas, inclusive as
   relocalizações. Preservar ID, cliente, propósito, horários, termo, modalidade,
   total de páginas e total de resultados. O filtro por classe é ausente nesta
   versão; não afirmar busca figurativa, fonética ou cobertura de classes afins.
4. Associar fatos por número oficial e `collection.links`. O detalhe aponta para
   `detailSearchId` da busca que efetivamente o abriu, na mesma execução e cliente.
   Não substituir isso apenas por posição no ranking ou pela primeira busca.
5. Os hashes das capturas usam SHA-256 de `JSON.stringify(snapshot)` em UTF-8,
   na ordem de chaves do arquivo emitido. A função `snapshotSha256` está exportada
   por `dist/skill-integration/index.js` após build. Conferir hashes e referências
   se houver sinal de edição, mistura de arquivos ou divergência; suspender uso
   dos dados inconsistentes. Hash não comprova autenticidade oficial.
6. `evidence` é o bundle factual legado; seu `collectedAt` representa o fim da
   coleta. Preferir os horários e vínculos por operação em `collection` para
   atribuição de origem. As petições usam `petitionParty` no bundle e `client`
   nos snapshots públicos; ambos são a parte da petição, nunca a sessão HTTP.
7. Manter fatos coletados separados da interpretação. A coleta nasce com
   `review.status: pending-skill-review` e recomendação nula. Aplicar
   `roteiro-preventivo.md` e `modelo-relatorio.md`; registrar comparações, riscos,
   fontes e pendências em relatório de revisão separado, citando `run.id`.

Os snapshots são dados públicos interpretados pelo parser, sem HTML bruto,
cookies, identificadores opacos de sessão ou credenciais. `rawHtmlCaptured` é
falso. Não alegar preservação integral de HTML, imagens, peças ou metadados de
cada página. O JSON não permite reabrir detalhes: isso exige nova busca e objeto
original da sessão ativa.

## Estado conhecido e limites

A documentação do projeto registra os testes desta rodada e a origem do motor.
O replay e a suíte offline foram verificados em 05/11/2026. A tentativa de coleta
real falhou; um diagnóstico encontrou `ENOTFOUND` antes de resposta HTTP. Portanto
não afirmar validação atual ponta a ponta com o INPI sem nova execução concluída.

Mesmo com coleta real bem-sucedida, não aprovar automaticamente negócio,
titularidade, autoria, classes, registrabilidade, variantes, Viena, terceiros,
uso anterior, prioridades, peças decisivas, confronto, RPI, estratégia ou depósito.
Busca vazia não equivale a disponibilidade; evidência insuficiente exige
conclusão preliminar ou inconclusiva.
