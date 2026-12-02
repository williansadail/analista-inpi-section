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

## Qualidade

- Manter o TypeScript em modo estrito.
- Adicionar ou atualizar testes para cada comportamento implementado.
- Executar `npm run check` antes de considerar uma mudanca concluida.
- Nao versionar segredos, credenciais, artefatos de build ou relatorios de teste.
- Documentar decisoes e comandos relevantes no README.
