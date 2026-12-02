import { CandidateEnrichmentError } from './candidate-enrichment.error.js';
import type {
  CandidateEnrichmentClient,
  EnrichedTrademarkCandidate,
  EnrichRankedCandidatesInput,
} from './candidate-enrichment.types.js';
import type { TrademarkResultOrigin } from '../search-execution/trademark-search-execution.types.js';

const deduplicateOrigins = (origins: readonly TrademarkResultOrigin[]) => {
  const seen = new Set<string>();
  return origins.filter((origin) => {
    const key = JSON.stringify([origin.term, origin.mode, origin.reason]);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

export const enrichRankedCandidates = async ({
  candidates,
  createClient,
}: EnrichRankedCandidatesInput): Promise<EnrichedTrademarkCandidate[]> => {
  if (!Array.isArray(candidates)) {
    throw new CandidateEnrichmentError(
      'INVALID_SELECTED_CANDIDATES',
      'Os candidatos selecionados devem ser informados como uma lista.',
    );
  }

  const enriched: EnrichedTrademarkCandidate[] = [];
  const usedClients = new Set<CandidateEnrichmentClient>();

  for (const candidate of candidates) {
    const processNumber = candidate.rankedResult.result.processNumber;
    let client: CandidateEnrichmentClient;
    try {
      client = createClient();
    } catch (cause) {
      throw new CandidateEnrichmentError(
        'CLIENT_CREATION_FAILED',
        `Não foi possível criar o cliente para o processo ${processNumber}.`,
        { cause },
      );
    }
    if (usedClients.has(client)) {
      throw new CandidateEnrichmentError(
        'CLIENT_REUSE_NOT_SUPPORTED',
        `A factory reutilizou um cliente ao enriquecer o processo ${processNumber}.`,
      );
    }
    usedClients.add(client);

    let enrichedCandidate: EnrichedTrademarkCandidate | undefined;
    const origins = deduplicateOrigins(candidate.rankedResult.result.origins);
    for (const origin of origins) {
      let response;
      try {
        response = await client.searchTrademark({
          mark: origin.term,
          mode: origin.mode,
        });
      } catch (cause) {
        throw new CandidateEnrichmentError(
          'SEARCH_FAILED',
          `A busca da origin "${origin.term}" falhou ao relocalizar o processo ${processNumber}.`,
          { cause },
        );
      }

      const relocatedResult = response.results.find(
        (result) => result.processNumber === processNumber,
      );
      if (!relocatedResult) {
        continue;
      }

      let detail;
      try {
        detail = await client.getTrademarkProcess(relocatedResult);
      } catch (cause) {
        throw new CandidateEnrichmentError(
          'DETAIL_FAILED',
          `A obtenção do detalhe do processo ${processNumber} falhou.`,
          { cause },
        );
      }
      if (detail.processNumber !== processNumber) {
        throw new CandidateEnrichmentError(
          'PROCESS_DETAIL_MISMATCH',
          `O detalhe retornado pertence ao processo ${detail.processNumber}, não ao processo ${processNumber}.`,
        );
      }

      enrichedCandidate = {
        rank: candidate.rank,
        rankedResult: candidate.rankedResult,
        detail,
        matchedOrigin: origin,
      };
      break;
    }

    if (!enrichedCandidate) {
      throw new CandidateEnrichmentError(
        'PROCESS_NOT_RELOCATED',
        `O processo ${processNumber} não foi relocalizado por nenhuma origin.`,
      );
    }
    enriched.push(enrichedCandidate);
  }

  return enriched;
};
