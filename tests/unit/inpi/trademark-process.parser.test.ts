import { readFile } from 'node:fs/promises';

import { load } from 'cheerio';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  InpiProcessParserError,
  type InpiProcessParserErrorCode,
} from '../../../src/inpi/errors/inpi-process-parser.error.js';
import { parseTrademarkProcessHtml } from '../../../src/inpi/parsers/trademark-process.parser.js';

const fixtureUrl = new URL(
  '../../fixtures/inpi/process-detail-section-816271577.html',
  import.meta.url,
);
const emptyOptionalsFixtureUrl = new URL(
  '../../fixtures/inpi/process-detail-synthetic-empty-optionals.html',
  import.meta.url,
);
const publicationVariantsFixtureUrl = new URL(
  '../../fixtures/inpi/process-detail-synthetic-publication-variants.html',
  import.meta.url,
);
const duolingoFixtureUrl = new URL(
  '../../fixtures/inpi/real/process-detail-923434771.html',
  import.meta.url,
);
const recentChatGptFixtureUrl = new URL(
  '../../fixtures/inpi/real/process-detail-941431673.html',
  import.meta.url,
);
const madridChatGptFixtureUrl = new URL(
  '../../fixtures/inpi/real/process-detail-501719941.html',
  import.meta.url,
);

let validHtml: string;
let emptyOptionalsHtml: string;
let publicationVariantsHtml: string;
let duolingoHtml: string;
let recentChatGptHtml: string;
let madridChatGptHtml: string;

const expectParserError = (
  operation: () => unknown,
  expectedCode: InpiProcessParserErrorCode,
) => {
  try {
    operation();
    throw new Error('Era esperado um InpiProcessParserError.');
  } catch (error) {
    expect(error).toBeInstanceOf(InpiProcessParserError);
    expect((error as InpiProcessParserError).code).toBe(expectedCode);
  }
};

beforeAll(async () => {
  [
    validHtml,
    emptyOptionalsHtml,
    publicationVariantsHtml,
    duolingoHtml,
    recentChatGptHtml,
    madridChatGptHtml,
  ] = await Promise.all([
    readFile(fixtureUrl, 'utf8'),
    readFile(emptyOptionalsFixtureUrl, 'utf8'),
    readFile(publicationVariantsFixtureUrl, 'utf8'),
    readFile(duolingoFixtureUrl, 'utf8'),
    readFile(recentChatGptFixtureUrl, 'utf8'),
    readFile(madridChatGptFixtureUrl, 'utf8'),
  ]);
});

describe('parseTrademarkProcessHtml', () => {
  it('interpreta o detalhe sanitizado do processo SECTION', () => {
    const detail = parseTrademarkProcessHtml(validHtml);

    expect(detail).toMatchObject({
      processNumber: '816271577',
      mark: 'SECTION',
      status: 'Arquivado',
      presentation: 'Nominativa',
      nature: 'De Produto',
      holder: 'STAGIO CALCADOS LIMITADA',
      filingDate: '21/06/1991',
    });
    expect(detail.classes).toEqual([
      {
        code: '25',
        system: 'national',
        specifications: [
          'Roupas e acessórios do vestuário de uso comum.',
          'Roupas e acessórios do vestuário para prática de esportes.',
          'Roupas e acessórios do vestuário de uso profissional.',
        ],
      },
    ]);
    expect(detail).not.toHaveProperty('class');
    expect(detail).not.toHaveProperty('specifications');
    expect(detail.publications).toHaveLength(5);
    expect(detail.publications.map(({ dispatchCode }) => dispatchCode)).toEqual([
      '150',
      '275',
      '210',
      '350',
      '300',
    ]);
    expect(detail.concessionDate).toBeUndefined();
    expect(detail.validityDate).toBeUndefined();
    expect(detail.representative).toBeUndefined();
    expect(detail.petitions).toEqual([]);
  });

  it('interpreta a classe Nice e as publicações modernas do processo DUOLINGO', () => {
    const detail = parseTrademarkProcessHtml(duolingoHtml);

    expect(detail).toMatchObject({
      processNumber: '923434771',
      mark: 'DUOLINGO',
      status: 'Registro de marca em vigor',
      filingDate: '29/06/2021',
      concessionDate: '21/06/2022',
      validityDate: '21/06/2032',
      representative: 'Dannemann, Siemsen, Bigler & Ipanema Moreira',
    });
    expect(detail.classes).toEqual([
      {
        code: '14',
        system: 'nice',
        edition: '11',
        status: 'Vide Situação do Processo',
        specifications: [
          'Alfinetes de lapela; alfinetes decorativos, a saber, alfinetes de lapela ornamentais, alfinetes ornamentais originais; joias e bijuterias.',
        ],
      },
    ]);
    expect(detail.publications).toHaveLength(3);
    expect(detail.publications[0]).toEqual({
      rpi: '2685',
      date: '21/06/2022',
      dispatchDescription: 'Concessão de registro',
      complement: '',
    });
    expect(detail.publications.every((item) => !item.dispatchCode)).toBe(true);
    expect(detail.petitions).toEqual([
      {
        protocolNumber: '800220195793',
        date: '07/06/2022',
        service:
          '372 Primeiro decênio de vigência de registro de marca e expedição de certificado de registro - retribuição paga no prazo ordinário - valor por classe',
        client: 'DUOLINGO, INC.',
      },
      {
        protocolNumber: '850210269692',
        date: '29/06/2021',
        service:
          '394 Pedido de registro de marca (com especificação de livre preenchimento) - valor por classe',
        client: 'DUOLINGO, INC.',
      },
    ]);
  });

  it('interpreta o processo recente CHATGPT sem exigir código de despacho', () => {
    const detail = parseTrademarkProcessHtml(recentChatGptHtml);

    expect(detail).toMatchObject({
      processNumber: '941431673',
      mark: 'CHATGPT',
      status: 'Aguardando exame de mérito',
      filingDate: '29/09/2025',
      representative: 'Rodrigo Affonso de Ouro Preto Santos',
    });
    expect(detail.classes).toEqual([
      {
        code: '09',
        system: 'nice',
        edition: '12',
        status: 'Vide Situação do Processo',
        specifications: [
          'Software e programas de computador gravados e para download; ferramentas de desenvolvimento de software; software interativo e aplicativos para dispositivos móveis.',
        ],
      },
    ]);
    expect(detail.publications).toEqual([
      {
        rpi: '2859',
        date: '21/10/2025',
        dispatchDescription:
          'Publicação de pedido de registro para oposição (exame formal concluído)',
        complement: '',
      },
    ]);
    expect(detail.concessionDate).toBeUndefined();
    expect(detail.validityDate).toBeUndefined();
    expect(detail.petitions).toEqual([
      {
        protocolNumber: '850250574880',
        date: '29/09/2025',
        service:
          '394 Pedido de registro de marca (com especificação de livre preenchimento) - valor por classe',
        client: 'OPENAI OPCO, LLC',
      },
    ]);
  });

  it('mantém duas classes e especificações independentes no processo CHATGPT Madri', () => {
    const detail = parseTrademarkProcessHtml(madridChatGptHtml);

    expect(detail).toMatchObject({
      processNumber: '501719941',
      mark: 'CHATGPT',
      status: 'Registro de marca em vigor (Madri)',
      filingDate: '10/02/2023',
      concessionDate: '13/08/2024',
      validityDate: '10/02/2033',
      representative: 'Rodrigo Affonso de Ouro Preto Santos',
    });
    expect(detail.classes).toEqual([
      {
        code: '09',
        system: 'nice',
        edition: '12',
        status: 'Deferida',
        specifications: [
          'Downloadable computer programs and software for natural language processing, generation, understanding and analysis.',
          'Programas de computador baixáveis e software para processamento, geração, compreensão e análise de linguagem natural.',
        ],
      },
      {
        code: '42',
        system: 'nice',
        edition: '12',
        status: 'Deferida',
        specifications: [
          'Providing online non-downloadable software for natural language processing, generation, understanding and analysis.',
          'Provimento de software online não baixável para processamento, geração, entendimento e análise de linguagem natural.',
        ],
      },
    ]);
    expect(detail.publications).toHaveLength(7);
    expect(
      detail.publications.filter(({ rpi }) => rpi === '2748'),
    ).toHaveLength(2);
    expect(detail.publications.every((item) => !item.dispatchCode)).toBe(true);
    expect(detail.publications[0]?.dispatchDescription).toBe(
      'Deferimento da petição',
    );
    expect(detail.petitions).toEqual([
      {
        protocolNumber: '850260183799',
        date: '20/04/2026',
        service: '385 Nomeação, destituição ou substituição de procurador',
        client: 'OPENAI OPCO, LLC',
      },
      {
        protocolNumber: '850230375755',
        date: '08/08/2023',
        service: '385 Nomeação, destituição ou substituição de procurador',
        client: 'OPENAI OPCO, LLC',
      },
      {
        protocolNumber: '301230007282',
        date: '05/06/2023',
        service: '395 Petição de tradução',
        client: 'DIRMA/GABINETE',
      },
      {
        protocolNumber: '850230176665',
        date: '18/04/2023',
        service:
          '3011 Designação recebida (Artigo 3ter - Protocolo de Madri) - valor por classe',
        client: 'INSTITUTO NACIONAL DA PROPRIEDADE INDUSTRIAL',
      },
    ]);
  });

  it('separa o código visível da descrição oculta do despacho', () => {
    const detail = parseTrademarkProcessHtml(validHtml);

    expect(detail.publications[0]).toEqual({
      rpi: '1271',
      date: '11/04/1995',
      dispatchCode: '150',
      dispatchDescription:
        'ARQUIVADO o Pedido de Registro, com base na norma legal indicada, ENCERRANDO-SE A INSTANCIA ADMINISTRATIVA.',
      complement:
        'PARÁG PRIMEIRO DO ART 83 DO CPI *INT. MARIO DE ALMEIDA & CIA',
    });
    expect(detail.publications[0]?.dispatchCode).not.toContain('Descrição');
    expect(detail.publications[2]?.dispatchDescription).toContain('decisão');
  });

  it('aceita despacho sem descrição oculta e mantém somente o código', () => {
    const $ = load(validHtml);
    $('table.publications td span[hidden]').remove();

    const detail = parseTrademarkProcessHtml($.html());

    expect(detail.publications.map(({ dispatchCode }) => dispatchCode)).toEqual([
      '150',
      '275',
      '210',
      '350',
      '300',
    ]);
    expect(detail.publications[0]).not.toHaveProperty('dispatchDescription');
  });

  it('preserva acentuação nas especificações e publicações', () => {
    const detail = parseTrademarkProcessHtml(validHtml);

    expect(detail.classes[0]?.specifications[1]).toContain('acessórios');
    expect(detail.classes[0]?.specifications[2]).toContain('vestuário');
    expect(detail.publications[0]?.complement).toContain('PARÁG');
    expect(detail.publications[2]?.dispatchDescription).toContain('decisão');
  });

  it('retorna os campos opcionais vazios do processo SECTION sem inventar valores', () => {
    const detail = parseTrademarkProcessHtml(validHtml);

    expect(detail.processNumber).toBe('816271577');
    expect(detail.concessionDate).toBeUndefined();
    expect(detail.validityDate).toBeUndefined();
    expect(detail.representative).toBeUndefined();
    expect(detail.petitions).toEqual([]);
  });

  it('aceita blocos opcionais ausentes e uma tabela de publicações vazia', () => {
    const detail = parseTrademarkProcessHtml(emptyOptionalsHtml);

    expect(detail).toMatchObject({
      processNumber: '816271577',
      mark: 'SECTION',
      filingDate: '21/06/1991',
      petitions: [],
      publications: [],
    });
    expect(detail.classes).toHaveLength(1);
    expect(detail.classes[0]?.specifications).toEqual([
      'Roupas e acessórios do vestuário de uso comum.',
      'Roupas e acessórios do vestuário para prática de esportes.',
      'Roupas e acessórios do vestuário de uso profissional.',
    ]);
    expect(detail.concessionDate).toBeUndefined();
    expect(detail.validityDate).toBeUndefined();
    expect(detail.representative).toBeUndefined();
  });

  it('aceita complemento vazio sem misturá-lo à descrição do despacho', () => {
    const detail = parseTrademarkProcessHtml(publicationVariantsHtml);

    expect(detail.publications).toEqual([
      {
        rpi: '1271',
        date: '11/04/1995',
        dispatchCode: '150',
        dispatchDescription: 'ARQUIVADO o Pedido de Registro.',
        complement: '',
      },
      {
        rpi: '1244',
        date: '04/10/1994',
        dispatchCode: '275',
        complement: 'INT. MARIO DE ALMEIDA & CIA',
      },
    ]);
  });

  it('preserva specifications como string[] dentro da classe', () => {
    const detail = parseTrademarkProcessHtml(publicationVariantsHtml);

    expect(detail.classes[0]?.specifications).toEqual([
      'Roupas e acessórios do vestuário de uso comum.',
      'Roupas e acessórios do vestuário para prática de esportes.',
    ]);
    expect(
      detail.classes[0]?.specifications.every(
        (value) => typeof value === 'string',
      ),
    ).toBe(true);
  });

  it('ignora mudanças visuais e conteúdo decorativo irrelevante', () => {
    const changedHtml = validHtml
      .replace('class="process-summary"', 'class="visual-class-changed"')
      .replace(
        '<main>',
        '<main>\n<aside data-decoration="true">Conteúdo decorativo adicional</aside>',
      )
      .replace('<td>SECTION</td>', '<td>  SECTION  </td>');

    expect(parseTrademarkProcessHtml(changedHtml)).toEqual(
      parseTrademarkProcessHtml(validHtml),
    );
  });

  it('não depende do texto auxiliar associado ao cabeçalho de vigência', () => {
    const changedHtml = validHtml.replace(
      '<th>Data de Vigência</th>',
      '<th>Data de Vigência <span hidden>Texto auxiliar variável</span></th>',
    );

    const detail = parseTrademarkProcessHtml(changedHtml);

    expect(detail.filingDate).toBe('21/06/1991');
    expect(detail.validityDate).toBeUndefined();
  });

  it('trata datas opcionais ausentes da tabela como undefined', () => {
    const changedHtml = emptyOptionalsHtml
      .replace('<th>Data de Concessão</th>', '')
      .replace('<th>Data de Vigência</th>', '')
      .replace(
        '<tbody><tr><td>21/06/1991</td><td></td><td></td></tr>',
        '<tbody><tr><td>21/06/1991</td></tr>',
      );

    const detail = parseTrademarkProcessHtml(changedHtml);

    expect(detail.concessionDate).toBeUndefined();
    expect(detail.validityDate).toBeUndefined();
  });

  it('trata procurador vazio como undefined', () => {
    const changedHtml = recentChatGptHtml.replace(
      '<td>Rodrigo Affonso de Ouro Preto Santos</td>',
      '<td>   </td>',
    );

    expect(
      parseTrademarkProcessHtml(changedHtml).representative,
    ).toBeUndefined();
  });

  it('tolera whitespace e texto auxiliar irrelevante na tabela de petições', () => {
    const changedHtml = duolingoHtml
      .replace('<td>Protocolo</td>', '<td> Protocolo </td>')
      .replace(
        '<td>Serviço</td>',
        '<td>Serviço <span hidden>Texto auxiliar variável</span></td>',
      )
      .replace('<td>800220195793</td>', '<td>  800220195793  </td>');

    const detail = parseTrademarkProcessHtml(changedHtml);

    expect(detail.petitions).toHaveLength(2);
    expect(detail.petitions[0]?.protocolNumber).toBe('800220195793');
  });

  it('tolera whitespace, elementos decorativos e aninhamento irrelevante', () => {
    const detail = parseTrademarkProcessHtml(publicationVariantsHtml);

    expect(detail).toMatchObject({
      processNumber: '816271577',
      mark: 'SECTION',
      status: 'Arquivado',
      holder: 'STAGIO CALCADOS LIMITADA',
      filingDate: '21/06/1991',
    });
    expect(detail.classes[0]?.code).toBe('25');
  });

  it('gera erro controlado para HTML vazio', () => {
    expectParserError(() => parseTrademarkProcessHtml('   '), 'EMPTY_HTML');
  });

  it('gera erro quando o número do processo está ausente', () => {
    const changedHtml = validHtml.replace('Nº do Processo:', 'Identificador:');

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'PROCESS_NUMBER_NOT_FOUND',
    );
  });

  it('gera erro quando a marca está ausente', () => {
    const changedHtml = validHtml.replace('<th>Marca:</th>', '<th>Nome:</th>');

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'MARK_NOT_FOUND',
    );
  });

  it('falha explicitamente para bloco principal incompatível', () => {
    const changedHtml = validHtml.replace('Situação:', 'Estado do pedido:');

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INCOMPATIBLE_MAIN_BLOCK',
    );
  });

  it.each([
    [
      'titular',
      'STAGIO CALCADOS LIMITADA',
      'INCOMPATIBLE_MAIN_BLOCK' as const,
    ],
    ['data de depósito', '21/06/1991', 'INCOMPATIBLE_MAIN_BLOCK' as const],
    [
      'especificação',
      'Roupas e acessórios do vestuário de uso comum.',
      'INVALID_CLASSIFICATION_ROW' as const,
    ],
  ])(
    'falha explicitamente quando o campo obrigatório %s está vazio',
    (_, value, expectedCode) => {
      const changedHtml = validHtml.replace(value, '');

      expectParserError(
        () => parseTrademarkProcessHtml(changedHtml),
        expectedCode,
      );
    },
  );

  it('rejeita múltiplas classes inesperadas na classificação nacional antiga', () => {
    const $ = load(validHtml);
    const classificationTable = $('th')
      .filter((_, element) => $(element).text().trim() === 'Classe Nacional')
      .first()
      .closest('table');
    classificationTable.find('tbody tr').eq(1).prepend('<td>35</td>');

    expectParserError(
      () => parseTrademarkProcessHtml($.html()),
      'INVALID_CLASSIFICATION_ROW',
    );
  });

  it('distingue estrutura de classificação desconhecida', () => {
    const changedHtml = validHtml.replace(
      'Classe Nacional',
      'Categoria desconhecida',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'UNSUPPORTED_CLASSIFICATION_STRUCTURE',
    );
  });

  it('distingue linha inválida em uma classificação Nice conhecida', () => {
    const changedHtml = duolingoHtml.replace('NCL(11) 14', 'classe sem código');

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INVALID_CLASSIFICATION_ROW',
    );
  });

  it('rejeita código de classe Nice duplicado na mesma tabela', () => {
    const changedHtml = madridChatGptHtml.replace('NCL(12) 42', 'NCL(12) 09');

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INVALID_CLASSIFICATION_ROW',
    );
  });

  it('falha explicitamente para tabela de petições com cabeçalho incompatível', () => {
    const changedHtml = duolingoHtml.replace(
      '<td>Cliente</td>',
      '<td>Coluna desconhecida</td>',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INCOMPATIBLE_PETITIONS_TABLE',
    );
  });

  it('rejeita linha de petição malformada', () => {
    const changedHtml = duolingoHtml.replace(
      '<td>800220195793</td>',
      '<td></td>',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'UNEXPECTED_PETITION_ROW',
    );
  });

  it('rejeita data opcional preenchida em formato incompatível', () => {
    const changedHtml = duolingoHtml.replace(
      '<td>21/06/2022</td><td>21/06/2032</td>',
      '<td>data desconhecida</td><td>21/06/2032</td>',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INCOMPATIBLE_MAIN_BLOCK',
    );
  });

  it('falha se a tabela de publicações perder um cabeçalho essencial', () => {
    const changedHtml = validHtml.replace(
      '<th>Complemento do Despacho</th>',
      '<th>Observação</th>',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'INCOMPATIBLE_PUBLICATIONS_TABLE',
    );
  });

  it('rejeita linha de publicação malformada', () => {
    const $ = load(validHtml);
    const publicationsHeader = $('th')
      .toArray()
      .find((header) => $(header).text() === 'RPI');
    const publicationsTable = publicationsHeader
      ? $(publicationsHeader).closest('table').get(0)
      : undefined;
    if (!publicationsTable) {
      throw new Error('Fixture sem tabela de publicações para preparação do teste.');
    }
    $(publicationsTable).find('tbody tr').first().children('td').eq(1).remove();

    expectParserError(
      () => parseTrademarkProcessHtml($.html()),
      'UNEXPECTED_PUBLICATION_ROW',
    );
  });

  it('rejeita texto desconhecido misturado ao código de despacho', () => {
    const changedHtml = validHtml.replace(
      '150 <span hidden>Descrição Despacho 150',
      '150 conteúdo sem rótulo <span hidden>Descrição Despacho 150',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'UNEXPECTED_PUBLICATION_ROW',
    );
  });

  it('rejeita publicação sem código e sem descrição de despacho', () => {
    const changedHtml = duolingoHtml.replace(
      '<td>Concessão de registro</td>',
      '<td></td>',
    );

    expectParserError(
      () => parseTrademarkProcessHtml(changedHtml),
      'UNEXPECTED_PUBLICATION_ROW',
    );
  });
});
