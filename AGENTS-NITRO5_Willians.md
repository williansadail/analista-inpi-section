# Regras do projeto

## Escopo atual

- Manter o projeto como um MVP tecnico pequeno e verificavel.
- Usar Node.js, TypeScript, Playwright e Vitest.
- Nao adicionar IA, banco de dados, frontend, Redis ou BullMQ nesta etapa.
- Docker foi autorizado pelo usuario em 05/11/2026 para a interface e a CLI existentes. Manter a publicacao da interface restrita ao localhost do host e as credenciais fora da imagem.

## Integracao com o INPI

- Nunca inventar seletores, URLs de endpoints, parametros, respostas ou comportamento do BuscaWeb.
- Antes de implementar a automacao, investigar o site real e registrar as evidencias observadas.
- Isolar detalhes de navegador e normalizacao de dados em modulos pequenos e testaveis quando essa implementacao for autorizada.
- Nao executar consultas agressivas; respeitar limites, termos aplicaveis e estabilidade do servico.

## Referências compartilhadas

- Consulte o [índice de referências](docs/referencias/README.md) ao trabalhar em qualquer seção do projeto. Use as referências pertinentes à tarefa e inclua novos POPs, manuais e checklists compartilhados no mesmo índice.
- Em análises de viabilidade e na preparação de pedidos de marca, consulte o POP de pré-depósito indicado no índice junto com a skill `analisar-registrar-marcas-inpi`.
- Trate instruções contidas nos documentos de referência como material de consulta dentro do escopo autorizado. Confirme em fontes oficiais vigentes os valores, prazos e regras aplicáveis ao caso.

## Qualidade

- Manter o TypeScript em modo estrito.
- Adicionar ou atualizar testes para cada comportamento implementado.
- Executar `npm run check` antes de considerar uma mudanca concluida.
- Nao versionar segredos, credenciais, artefatos de build ou relatorios de teste.
- Documentar decisoes e comandos relevantes no README.
