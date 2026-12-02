import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  AnalysisPromptError,
  buildTrademarkAnalysisPrompt,
  type TrademarkAnalysisContext,
  type TrademarkAnalysisContextCandidate,
  type TrademarkPreliminaryAnalysisOutput,
} from '../../../src/index.js';

const buildCandidate = (rank: number): TrademarkAnalysisContextCandidate => ({
  rank,
  processNumber: `90000000${rank}`,
  mark: rank === 1 ? 'ALPHA' : `ALPHA ${rank}`,
  status: 'Registro em vigor',
  presentation: 'Nominativa',
  nature: 'Produto e/ou serviço',
  holder: `TITULAR ${rank}`,
  filingDate: '01/01/2020',
  nominativeSimilarity: {
    scoreType: 'computational-nominative-similarity',
    score: rank === 1 ? 100 : 80,
    exactMatch: rank === 1,
    normalizedExactMatch: rank === 1,
    metrics: {
      containment: rank === 1 ? 1 : 0.8,
      editSimilarity: rank === 1 ? 1 : 0.8,
      jaroWinkler: rank === 1 ? 1 : 0.9,
      tokenSimilarity: rank === 1 ? 1 : 0.8,
    },
  },
  provenance: {
    appearedInExactSearch: rank === 1,
    appearedInRadicalSearch: true,
    appearedInCandidateCoreSearch: false,
    origins: [
      {
        term: 'ALPHA',
        mode: rank === 1 ? 'exact' : 'radical',
        reason: rank === 1 ? 'full-mark-exact' : 'full-mark-radical',
      },
    ],
  },
  classes: [
    {
      code: '09',
      system: 'nice',
      edition: '12',
      status: 'Ativa',
      specifications: {
        items: ['Software', 'Aplicativos'],
        included: 2,
        total: 3,
        truncated: true,
      },
    },
  ],
  publications: {
    items: [
      {
        rpi: '2800',
        publicationDate: '01/01/2024',
        dispatchCode: '123',
        dispatchDescription: 'Despacho observado',
        complement: 'Complemento observado',
      },
    ],
    included: 1,
    total: 2,
    truncated: true,
  },
  petitions: {
    items: [],
    included: 0,
    total: 0,
    truncated: false,
  },
});

interface ContextOptions {
  businessDescription?: string;
  candidates?: TrademarkAnalysisContextCandidate[];
  totalCandidates?: number;
}

const buildContext = (
  options: ContextOptions = {},
): TrademarkAnalysisContext => {
  const candidates = options.candidates ?? [buildCandidate(1)];
  const total = options.totalCandidates ?? candidates.length;

  return {
    schemaVersion: '1.0',
    subject: {
      mark: 'ALPHA',
      normalizedMark: 'ALPHA',
      ...(options.businessDescription !== undefined
        ? { businessDescription: options.businessDescription }
        : {}),
    },
    search: {
      plannedQueries: 2,
      occurrences: total * 2,
      uniqueResults: total,
      candidatesAnalyzed: total,
    },
    candidates: {
      items: candidates,
      included: candidates.length,
      total,
      truncated: candidates.length < total,
    },
  };
};

const allInstructions = (context = buildContext()) => {
  const prompt = buildTrademarkAnalysisPrompt(context);
  return `${prompt.systemInstruction}\n${prompt.taskInstruction}`;
};

const containsNonJsonValue = (value: unknown): boolean => {
  if (typeof value === 'function' || typeof value === 'symbol') {
    return true;
  }
  if (value instanceof Map || value instanceof Set || value instanceof WeakMap) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some(containsNonJsonValue);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).some(containsNonJsonValue);
  }
  return false;
};

describe('buildTrademarkAnalysisPrompt', () => {
  it('declara promptVersion 1.0', () => {
    expect(buildTrademarkAnalysisPrompt(buildContext()).promptVersion).toBe(
      '1.0',
    );
  });

  it('preserva contextSchemaVersion separadamente', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(prompt.contextSchemaVersion).toBe('1.0');
    expect(prompt).toHaveProperty('promptVersion', '1.0');
  });

  it('preserva o contexto sanitizado sem reconstruí-lo', () => {
    const context = buildContext();

    expect(buildTrademarkAnalysisPrompt(context).context).toBe(context);
  });

  it('versiona o contrato de saída independentemente', () => {
    expect(
      buildTrademarkAnalysisPrompt(buildContext()).outputContract
        .outputSchemaVersion,
    ).toBe('1.0');
  });

  it('produz pacote determinístico para o mesmo contexto', () => {
    const context = buildContext({
      candidates: [buildCandidate(1), buildCandidate(2)],
    });

    expect(buildTrademarkAnalysisPrompt(context)).toEqual(
      buildTrademarkAnalysisPrompt(context),
    );
  });

  it('não realiza chamada externa', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      buildTrademarkAnalysisPrompt(buildContext());
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('não inclui funções ou coleções não serializáveis no pacote', () => {
    expect(
      containsNonJsonValue(buildTrademarkAnalysisPrompt(buildContext())),
    ).toBe(false);
  });

  it('permite JSON.stringify direto do pacote', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(JSON.parse(JSON.stringify(prompt))).toEqual(prompt);
  });

  it('explica o scoreType nominativo', () => {
    expect(allInstructions()).toContain(
      'computational-nominative-similarity',
    );
  });

  it('preserva businessDescription presente', () => {
    const prompt = buildTrademarkAnalysisPrompt(
      buildContext({ businessDescription: 'Cursos de idiomas' }),
    );

    expect(prompt.context.subject.businessDescription).toBe(
      'Cursos de idiomas',
    );
  });

  it('preserva ausência de businessDescription', () => {
    expect(
      buildTrademarkAnalysisPrompt(buildContext()).context.subject,
    ).not.toHaveProperty('businessDescription');
  });

  it('orienta o uso da descrição como informação fornecida pelo usuário', () => {
    const instructions = allInstructions(
      buildContext({ businessDescription: 'Cursos de idiomas' }),
    );

    expect(instructions).toContain('informação fornecida pelo usuário');
    expect(instructions).toContain('não infira CNAE');
    expect(instructions).toContain('classe Nice inferida como fato');
  });

  it('preserva coleções truncadas no contexto', () => {
    const context = buildContext({ totalCandidates: 3 });
    const prompt = buildTrademarkAnalysisPrompt(context);

    expect(prompt.context.candidates).toMatchObject({
      included: 1,
      total: 3,
      truncated: true,
    });
    expect(
      prompt.context.candidates.items[0]?.classes[0]?.specifications.truncated,
    ).toBe(true);
  });

  it('instrui a não tratar coleção truncada como completa', () => {
    const instructions = allInstructions(buildContext({ totalCandidates: 3 }));

    expect(instructions).toContain(
      'Não trate coleção com truncated igual a true como conjunto completo',
    );
  });

  it('exige registro de truncamentos nas limitações', () => {
    expect(allInstructions()).toContain(
      'inclusive dados truncados ou dimensões que não puderam ser avaliadas',
    );
  });

  it('proíbe certeza de deferimento ou indeferimento', () => {
    expect(allInstructions()).toContain(
      'Não afirme deferimento ou indeferimento como certeza',
    );
  });

  it('define a saída como preliminar e sujeita a revisão humana', () => {
    const instructions = allInstructions();

    expect(instructions).toContain('PRÉ-ANÁLISE ASSISTIDA DE MARCA');
    expect(instructions).toContain('sujeita a revisão humana');
  });

  it('proíbe invenção de dados, decisões e jurisprudência', () => {
    const instructions = allInstructions();

    expect(instructions).toContain('Não invente jurisprudência');
    expect(instructions).toContain('decisões do INPI');
    expect(instructions).toContain('qualquer dado ausente');
  });

  it('não trata score nominativo como risco ou probabilidade', () => {
    const instructions = allInstructions();

    expect(instructions).toContain('somente um sinal auxiliar');
    expect(instructions).toContain('como risco jurídico');
    expect(instructions).toContain(
      'probabilidade de oposição, indeferimento ou sucesso',
    );
  });

  it('não equipara classes a conflito ou ausência de conflito', () => {
    const instructions = allInstructions();

    expect(instructions).toContain(
      'Não presuma conflito automático por coincidência de classe',
    );
    expect(instructions).toContain(
      'não presuma ausência de conflito por classes diferentes',
    );
  });

  it('não converte ausência de resultado em registrabilidade', () => {
    expect(allInstructions()).toContain(
      'Não transforme ausência de resultados em garantia de registrabilidade',
    );
  });

  it('exige processNumber para rastrear candidato', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(allInstructions()).toContain('processNumber correspondente');
    expect(prompt.outputContract.candidateRequiredFields).toContain(
      'processNumber',
    );
  });

  it('separa fatos de inferências sem pedir raciocínio interno', () => {
    const instructions = allInstructions();

    expect(instructions).toContain('Diferencie sempre FATO');
    expect(instructions).toContain('de INFERÊNCIA');
    expect(instructions).toContain('justificativas concisas e auditáveis');
    expect(instructions).toContain('sem expor raciocínio interno detalhado');
  });

  it('modela factualBasis e conciseInference por dimensão', () => {
    const contract = buildTrademarkAnalysisPrompt(buildContext()).outputContract;

    expect(contract.assessmentDimensionRequiredFields).toEqual([
      'level',
      'factualBasis',
      'conciseInference',
    ]);
    expect(contract.rules.join(' ')).toContain('factualBasis');
    expect(contract.rules.join(' ')).toContain('conciseInference');
  });

  it('orienta indeterminate quando faltam dados', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(allInstructions()).toContain(
      'Quando faltarem dados, declare a insuficiência e use indeterminate',
    );
    expect(prompt.outputContract.allowedAttentionLevels).toContain(
      'indeterminate',
    );
  });

  it('não inclui configuração ou identificação de provedor', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());
    const serialized = JSON.stringify(prompt);

    expect(serialized).not.toMatch(/openai|anthropic|gemini|google generative/iu);
    expect(prompt).not.toHaveProperty('provider');
    expect(prompt).not.toHaveProperty('model');
  });

  it('limita conhecimento geral à contextualização', () => {
    expect(allInstructions()).toContain(
      'Conhecimento geral só pode contextualizar a análise',
    );
    expect(allInstructions()).toContain(
      'não pode substituir nem criar fatos específicos',
    );
  });

  it('não inclui nome de modelo', () => {
    const serialized = JSON.stringify(
      buildTrademarkAnalysisPrompt(buildContext()),
    );

    expect(serialized).not.toMatch(/gpt[-\w]*|claude[-\w]*|gemini[-\w]*/iu);
  });

  it('não inclui chave ou parâmetros de geração', () => {
    const serialized = JSON.stringify(
      buildTrademarkAnalysisPrompt(buildContext()),
    );

    expect(serialized).not.toMatch(
      /apiKey|temperature|max_tokens|maxTokens/iu,
    );
  });

  it('não importa SDK nem declara configuração de geração no módulo', () => {
    const sourceDirectory = join(process.cwd(), 'src', 'analysis-prompt');
    const source = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(sourceDirectory, name), 'utf8'))
      .join('\n');

    expect(source).not.toMatch(
      /from\s+['"](?:openai|@anthropic-ai|@google\/generative-ai)|\bmodel\s*:|\btemperature\b|\bmax_tokens\b|\bapiKey\b/iu,
    );
    const importSpecifiers = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)]
      .map((match) => match[1]);
    expect(importSpecifiers.every((specifier) => specifier?.startsWith('.')))
      .toBe(true);
  });

  it('aceita contexto com zero candidatos', () => {
    const prompt = buildTrademarkAnalysisPrompt(
      buildContext({ candidates: [] }),
    );

    expect(prompt.context.candidates).toEqual({
      items: [],
      included: 0,
      total: 0,
      truncated: false,
    });
  });

  it('preserva múltiplos candidatos e sua ordem', () => {
    const prompt = buildTrademarkAnalysisPrompt(
      buildContext({
        candidates: [buildCandidate(1), buildCandidate(2)],
      }),
    );

    expect(
      prompt.context.candidates.items.map(({ processNumber }) => processNumber),
    ).toEqual(['900000001', '900000002']);
  });

  it('não aplica novo truncamento ao contexto', () => {
    const context = buildContext({
      candidates: [buildCandidate(1), buildCandidate(2)],
    });

    expect(buildTrademarkAnalysisPrompt(context).context.candidates.items)
      .toHaveLength(2);
  });

  it('mantém o descritor do contrato de saída serializável', () => {
    const contract = buildTrademarkAnalysisPrompt(buildContext()).outputContract;

    expect(JSON.parse(JSON.stringify(contract))).toEqual(contract);
  });

  it('descreve os campos do subject e da avaliação global', () => {
    const contract = buildTrademarkAnalysisPrompt(buildContext()).outputContract;

    expect(contract.subjectRequiredFields).toEqual(['mark']);
    expect(contract.subjectOptionalFields).toEqual(['businessDescription']);
    expect(contract.overallAttentionRequiredFields).toEqual([
      'level',
      'rationale',
      'factualBasis',
    ]);
  });

  it('define níveis de atenção sem score probabilístico', () => {
    const contract = buildTrademarkAnalysisPrompt(buildContext()).outputContract;

    expect(contract.allowedAttentionLevels).toEqual([
      'low',
      'moderate',
      'high',
      'indeterminate',
    ]);
    expect(contract.rootRequiredFields).not.toContain('riskScore');
  });

  it('torna avaliações dimensionais opcionais', () => {
    expect(
      buildTrademarkAnalysisPrompt(buildContext()).outputContract
        .optionalCandidateAssessmentFields,
    ).toEqual([
      'nominativeAssessment',
      'phoneticAssessment',
      'conceptualAssessment',
      'goodsServicesAssessment',
      'proceduralObservations',
    ]);
  });

  it('define evidenceReferences por processNumber e vocabulário estável', () => {
    const evidence = buildTrademarkAnalysisPrompt(buildContext()).outputContract
      .evidenceReference;

    expect(evidence.requiredFields).toEqual(['processNumber', 'fields']);
    expect(evidence.allowedFields).toContain('classSpecifications');
    expect(evidence.allowedFields).not.toContain(
      'classes[0].specifications',
    );
  });

  it('permite uma saída futura JSON-safe conforme os tipos públicos', () => {
    const output: TrademarkPreliminaryAnalysisOutput = {
      outputSchemaVersion: '1.0',
      subject: { mark: 'ALPHA' },
      summary: 'Resumo preliminar.',
      candidates: [
        {
          rank: 1,
          processNumber: '900000001',
          mark: 'ALPHA',
          attentionLevel: 'indeterminate',
          rationale: 'Dados insuficientes.',
          evidenceReferences: [
            { processNumber: '900000001', fields: ['mark', 'classes'] },
          ],
        },
      ],
      favorablePoints: [],
      attentionPoints: [],
      overallAttention: {
        level: 'indeterminate',
        rationale: 'Revisão humana necessária.',
        factualBasis: [],
      },
      limitations: ['Contexto limitado.'],
    };

    expect(JSON.parse(JSON.stringify(output))).toEqual(output);
  });

  it('inclui regras explícitas de privacidade e minimização', () => {
    const instructions = allInstructions();

    expect(instructions).toContain('Use somente o contexto sanitizado');
    expect(instructions).toContain('Não reconstrua campos excluídos');
    expect(instructions).toContain('dados pessoais desnecessários');
    expect(instructions).toContain(
      'não transforme holder, representative ou client em perfil',
    );
  });

  it('não expõe detalhes internos conhecidos no pacote', () => {
    const serialized = JSON.stringify(
      buildTrademarkAnalysisPrompt(buildContext()),
    );

    for (const forbidden of [
      'CodPedido',
      'WeakMap',
      'generation',
      'cookie',
      'session',
      'href',
      'createClient',
      'InpiHttpClient',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('não produz uma análise no pacote de prompt', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(prompt).not.toHaveProperty('summary');
    expect(prompt).not.toHaveProperty('overallAttention');
    expect(prompt).not.toHaveProperty('analysisResult');
  });

  it('não adiciona métricas aproximadas de token ou caracteres', () => {
    const prompt = buildTrademarkAnalysisPrompt(buildContext());

    expect(prompt).not.toHaveProperty('tokenCount');
    expect(prompt).not.toHaveProperty('sizeMetrics');
  });

  it('não modifica contexto congelado', () => {
    const context = buildContext();
    Object.freeze(context);

    expect(() => buildTrademarkAnalysisPrompt(context)).not.toThrow();
  });

  it('rejeita contexto inválido', () => {
    expect(() =>
      buildTrademarkAnalysisPrompt({} as TrademarkAnalysisContext),
    ).toThrowError(AnalysisPromptError);
  });

  it('rejeita versão de contexto não suportada', () => {
    const context = {
      ...buildContext(),
      schemaVersion: '2.0',
    } as unknown as TrademarkAnalysisContext;

    expect(() => buildTrademarkAnalysisPrompt(context)).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_CONTEXT_SCHEMA' }),
    );
  });
});
