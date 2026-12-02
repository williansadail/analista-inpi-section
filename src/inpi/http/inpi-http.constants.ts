export const INPI_HTTP_URLS = {
  base: 'https://busca.inpi.gov.br/pePI/',
  anonymousLogin: 'https://busca.inpi.gov.br/pePI/servlet/LoginController',
  trademarkEntry:
    'https://busca.inpi.gov.br/pePI/jsp/marcas/Pesquisa_num_processo.jsp',
  trademarkSearchForm:
    'https://busca.inpi.gov.br/pePI/jsp/marcas/Pesquisa_classe_basica.jsp',
  trademarkSearch:
    'https://busca.inpi.gov.br/pePI/servlet/MarcasServletController',
} as const;

export const INPI_HTML_CONTENT_TYPE = 'text/html';
export const INPI_HTML_CHARSET = 'iso-8859-1';

export const INPI_SEARCH_MODE_PARAMETERS = {
  exact: {
    buscaExata: 'sim',
    txt: '',
  },
  radical: {
    buscaExata: 'nao',
    txt: 'Pesquisa Radical',
  },
} as const;

export const INPI_COMMON_SEARCH_PARAMETERS = {
  classeInter: '',
  registerPerPage: '20',
  botao: ' pesquisar » ',
  Action: 'searchMarca',
  tipoPesquisa: 'BY_MARCA_CLASSIF_BASICA',
} as const;

export const INPI_PAGINATION_PARAMETERS = {
  Action: 'nextPageMarca',
} as const;
