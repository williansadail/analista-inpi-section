import type { TrademarkApplicationResult } from '../../src/application/application.types.js';
import type { TrademarkAnalysisEvidenceBundle, TrademarkEvidenceProvenance } from '../../src/evidence/evidence.types.js';

const buildLocalUiEvidence = (mark: string): TrademarkAnalysisEvidenceBundle => {
  const metadata = {
    evidenceSchemaVersion: '1.0', collectedAt: '2026-08-16T12:00:00.000Z',
    source: 'INPI BuscaWeb', mark, normalizedMark: mark.toUpperCase(),
  } as const;
  const searchPlan = [
    { term: mark, mode: 'exact', reason: 'full-mark-exact' },
    { term: mark, mode: 'radical', reason: 'full-mark-radical' },
  ] as const;
  const uniqueResults = ['900000001', '900000002'].map((processNumber, index) => ({
    processNumber, mark: `${mark} ${index === 0 ? 'EDUCAÇÃO' : 'ACADEMIA'}`,
    status: 'Pedido em análise', holder: 'TITULAR EXEMPLO', class: 'NCL(12) 41',
    provenance: searchPlan.map((query): TrademarkEvidenceProvenance => ({
      source: metadata.source, searchTerm: query.term, searchMode: query.mode,
      reason: query.reason, processNumber, collectedAt: metadata.collectedAt,
    })),
  }));
  return {
    metadata, searchPlan: [...searchPlan], uniqueResults,
    executedSearches: searchPlan.map((query) => ({
      ...query, totalOccurrences: 2, totalPages: 1,
      results: uniqueResults.map((item) => ({ ...item,
        provenance: item.provenance.filter((origin) => origin.searchMode === query.mode),
      })),
    })),
    detailedProcesses: [{
      processNumber: '900000001', mark: `${mark} EDUCAÇÃO`,
      status: 'Pedido em análise', presentation: 'Nominativa', nature: 'Produto e/ou serviço',
      holder: 'TITULAR EXEMPLO', filingDate: '01/01/2024',
      classes: [{ code: '41', system: 'nice', specifications: ['Serviços de educação'] }],
      specifications: ['Serviços de educação'], petitions: [],
      publications: [{ rpi: '2800', date: '01/01/2024', complement: '', dispatchDescription: 'Publicação do pedido' }],
      provenance: uniqueResults[0]!.provenance,
    }],
    statistics: { plannedSearches: 2, executedSearches: 2, totalOccurrences: 4,
      uniqueProcesses: 2, detailedProcesses: 1, undetailedProcesses: 1 },
  };
};

export const buildLocalUiResult = (
  mark = 'ALPHA',
): TrademarkApplicationResult => ({
  evidence: buildLocalUiEvidence(mark),
  subject: {
    mark,
    normalizedMark: mark.toUpperCase(),
    businessDescription: 'Serviços educacionais digitais.',
  },
  preliminaryAnalysis: {
    outputSchemaVersion: '1.0',
    subject: {
      mark,
      businessDescription: 'Serviços educacionais digitais.',
    },
    summary:
      'Foi localizado um candidato relevante para avaliação técnica preliminar.',
    candidates: [
      {
        rank: 1,
        processNumber: '900000001',
        mark: `${mark} EDUCAÇÃO`,
        nominativeAssessment: {
          level: 'attention',
          factualBasis: ['As marcas compartilham o elemento nominativo principal.'],
          conciseInference: 'Existe proximidade nominativa que merece revisão.',
        },
        goodsServicesAssessment: {
          level: 'indeterminate',
          factualBasis: ['A especificação disponível foi limitada pelo contexto.'],
          conciseInference: 'Não há base completa para concluir afinidade.',
        },
        attentionLevel: 'moderate',
        rationale: 'Candidato com proximidade nominativa observável.',
        evidenceReferences: [
          {
            processNumber: '900000001',
            fields: ['mark', 'nominativeSimilarity', 'classes'],
          },
        ],
      },
    ],
    favorablePoints: ['A forma completa da marca possui elemento adicional.'],
    attentionPoints: ['Há coincidência no elemento nominativo principal.'],
    overallAttention: {
      level: 'moderate',
      rationale: 'Atenção preliminar baseada nos dados disponíveis.',
      factualBasis: ['Um candidato foi aprofundado.'],
    },
    limitations: [
      'A análise é preliminar e as coleções podem estar truncadas.',
    ],
  },
  candidates: [
    {
      rank: 1,
      processNumber: '900000001',
      mark: `${mark} EDUCAÇÃO`,
      status: 'Pedido em análise',
      presentation: 'Nominativa',
      nature: 'Produto e/ou serviço',
      holder: 'TITULAR EXEMPLO',
      filingDate: '01/01/2024',
      similarity: {
        scoreType: 'computational-nominative-similarity',
        score: 87.5,
        exactMatch: false,
        normalizedExactMatch: false,
      },
      classes: [
        {
          code: '41',
          system: 'nice',
          specifications: ['Serviços de educação'],
          totalSpecifications: 1,
          specificationsTruncated: false,
        },
      ],
      publications: { included: 1, total: 1, truncated: false },
      petitions: { included: 0, total: 0, truncated: false },
      dataTruncated: false,
    },
  ],
  executionStatistics: {
    plannedQueries: 2,
    totalOccurrences: 4,
    totalUniqueResults: 2,
    rankedResults: 2,
    selectedCandidates: 1,
    enrichedCandidates: 1,
    contextCandidates: 1,
    estimatedMaximumRelocationSearches: 2,
    estimatedDetailRequests: 1,
  },
  summary: {
    mark,
    normalizedMark: mark.toUpperCase(),
    totalUniqueResults: 2,
    selectedCandidates: 1,
    enrichedCandidates: 1,
    analyzedCandidates: 1,
    contextTruncated: false,
    outputSchemaVersion: '1.0',
  },
  warnings: ['Resultado de teste offline; nenhuma chamada externa foi feita.'],
});
