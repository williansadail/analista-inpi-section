export type TrademarkSimilarityBenchmarkGroup =
  | 'equality'
  | 'punctuation-spacing'
  | 'accents'
  | 'small-typo'
  | 'close-variation'
  | 'containment'
  | 'token-order'
  | 'shared-word'
  | 'distant-names'
  | 'potentially-problematic'
  | 'perfect-token-reordering'
  | 'extra-token'
  | 'missing-token'
  | 'common-shared-token'
  | 'token-typo'
  | 'short-token'
  | 'repeated-token'
  | 'different-token-count'
  | 'many-tokens'
  | 'ambiguous-tokenization';

export type TrademarkSimilarityBenchmarkClassification =
  | 'expected-behavior'
  | 'known-limitation'
  | 'possible-calibration'
  | 'possible-new-metric';

export interface TrademarkSimilarityBenchmarkCandidate {
  mark: string;
  expectedMatch?: 'exact' | 'normalized-exact';
  expectedTokenCoverage?: number;
  note?: string;
}

export interface TrademarkSimilarityBenchmarkRelation {
  above: string;
  below: string;
  note: string;
}

export interface TrademarkSimilarityBenchmarkObservation {
  classification: TrademarkSimilarityBenchmarkClassification;
  note: string;
}

export interface TrademarkSimilarityBenchmarkCase {
  id: string;
  target: string;
  groups: TrademarkSimilarityBenchmarkGroup[];
  candidates: TrademarkSimilarityBenchmarkCandidate[];
  expectedRelations: TrademarkSimilarityBenchmarkRelation[];
  expectedTokenCoverageRelations?: TrademarkSimilarityBenchmarkRelation[];
  observations: TrademarkSimilarityBenchmarkObservation[];
}

export const trademarkSimilarityBenchmarkCases: TrademarkSimilarityBenchmarkCase[] = [
  {
    id: 'the-haus-reference-ranking',
    target: 'THE HAUS',
    groups: [
      'equality',
      'punctuation-spacing',
      'close-variation',
      'containment',
      'shared-word',
      'distant-names',
    ],
    candidates: [
      { mark: 'THE HAUS', expectedMatch: 'exact' },
      { mark: 'THE-HAUS', expectedMatch: 'normalized-exact' },
      { mark: 'THE HOUSE' },
      { mark: 'HAUS' },
      { mark: 'HAUS DESIGN' },
      { mark: 'CASA BONITA' },
    ],
    expectedRelations: [
      { above: 'THE HAUS', below: 'THE-HAUS', note: 'literal precedes normalized equality' },
      { above: 'THE-HAUS', below: 'THE HOUSE', note: 'normalized equality precedes close spelling' },
      { above: 'THE HOUSE', below: 'CASA BONITA', note: 'close spelling precedes distant name' },
      { above: 'HAUS', below: 'HAUS DESIGN', note: 'short lexical identity precedes longer shared expression' },
      { above: 'HAUS DESIGN', below: 'CASA BONITA', note: 'shared token precedes unrelated tokens' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Reference ranking preserves exact and normalized exact precedence.' },
      { classification: 'possible-calibration', note: 'HAUS DESIGN receives lexical credit from a single shared token.' },
    ],
  },
  {
    id: 'duolingo-typos',
    target: 'DUOLINGO',
    groups: ['equality', 'small-typo', 'distant-names'],
    candidates: [
      { mark: 'DUOLINGO', expectedMatch: 'exact' },
      { mark: 'DUOLING' },
      { mark: 'DUOLONGO' },
      { mark: 'ALPHA DESIGN' },
    ],
    expectedRelations: [
      { above: 'DUOLINGO', below: 'DUOLING', note: 'exact precedes deletion typo' },
      { above: 'DUOLINGO', below: 'DUOLONGO', note: 'exact precedes substitution typo' },
      { above: 'DUOLING', below: 'ALPHA DESIGN', note: 'small typo precedes distant name' },
      { above: 'DUOLONGO', below: 'ALPHA DESIGN', note: 'small typo precedes distant name' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Both one-character variations remain above an unrelated expression.' },
    ],
  },
  {
    id: 'chatgpt-spacing',
    target: 'CHATGPT',
    groups: ['equality', 'punctuation-spacing', 'distant-names'],
    candidates: [
      { mark: 'CHATGPT', expectedMatch: 'exact' },
      { mark: 'CHAT GPT', expectedMatch: 'normalized-exact' },
      { mark: 'CHAT-GPT', expectedMatch: 'normalized-exact' },
      { mark: 'FLORES BRASIL' },
    ],
    expectedRelations: [
      { above: 'CHATGPT', below: 'CHAT GPT', note: 'literal precedes compact equivalence' },
      { above: 'CHAT GPT', below: 'FLORES BRASIL', note: 'compact equivalence precedes distant name' },
      { above: 'CHAT-GPT', below: 'FLORES BRASIL', note: 'punctuation equivalence precedes distant name' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'Compact comparison intentionally ignores simple segmentation differences.' },
    ],
  },
  {
    id: 'alpha-tech-variants',
    target: 'ALPHA TECH',
    groups: ['equality', 'punctuation-spacing', 'token-order', 'shared-word'],
    candidates: [
      { mark: 'ALPHA TECH', expectedMatch: 'exact' },
      { mark: 'ALPHA-TECH', expectedMatch: 'normalized-exact' },
      { mark: 'ALPHA.TECH', expectedMatch: 'normalized-exact' },
      { mark: 'TECH ALPHA' },
      { mark: 'ALPHA FOOD' },
    ],
    expectedRelations: [
      { above: 'ALPHA TECH', below: 'ALPHA-TECH', note: 'literal precedes punctuation equivalence' },
      { above: 'ALPHA-TECH', below: 'TECH ALPHA', note: 'compact equality precedes token reordering' },
      { above: 'ALPHA.TECH', below: 'ALPHA FOOD', note: 'punctuation equivalence precedes one shared word' },
      { above: 'ALPHA FOOD', below: 'TECH ALPHA', note: 'baseline favors positional character similarity over complete reordered tokens' },
    ],
    observations: [
      { classification: 'possible-new-metric', note: 'Token order changes Jaro-Winkler and Levenshtein enough for ALPHA FOOD to outrank TECH ALPHA.' },
    ],
  },
  {
    id: 'xpto-plus-punctuation',
    target: 'XPTO PLUS',
    groups: ['punctuation-spacing', 'shared-word', 'distant-names'],
    candidates: [
      { mark: 'XPTO PLUS', expectedMatch: 'exact' },
      { mark: 'XPTO-PLUS', expectedMatch: 'normalized-exact' },
      { mark: 'XPTO COSMETICOS' },
      { mark: 'CASA BONITA' },
    ],
    expectedRelations: [
      { above: 'XPTO PLUS', below: 'XPTO-PLUS', note: 'literal precedes punctuation equivalence' },
      { above: 'XPTO-PLUS', below: 'XPTO COSMETICOS', note: 'normalized equality precedes shared token' },
      { above: 'XPTO COSMETICOS', below: 'CASA BONITA', note: 'shared distinctive token precedes distant name' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Simple punctuation is normalized without changing the original candidate.' },
    ],
  },
  {
    id: 'cafe-accents',
    target: 'CAFE',
    groups: ['accents', 'containment', 'distant-names'],
    candidates: [
      { mark: 'CAFE', expectedMatch: 'exact' },
      { mark: 'CAFÉ', expectedMatch: 'normalized-exact' },
      { mark: 'CAFE BRASIL' },
      { mark: 'CASA BONITA' },
    ],
    expectedRelations: [
      { above: 'CAFE', below: 'CAFÉ', note: 'literal precedes accent-insensitive equivalence' },
      { above: 'CAFÉ', below: 'CAFE BRASIL', note: 'normalized equality precedes containment' },
      { above: 'CAFE BRASIL', below: 'CASA BONITA', note: 'full target token precedes distant name' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'Diacritics do not distinguish normalized exact matches.' },
    ],
  },
  {
    id: 'acao-accents',
    target: 'ACAO',
    groups: ['accents', 'containment', 'distant-names'],
    candidates: [
      { mark: 'ACAO', expectedMatch: 'exact' },
      { mark: 'AÇÃO', expectedMatch: 'normalized-exact' },
      { mark: 'ACAO DIGITAL' },
      { mark: 'FLORES BRASIL' },
    ],
    expectedRelations: [
      { above: 'ACAO', below: 'AÇÃO', note: 'literal precedes accent-insensitive equivalence' },
      { above: 'AÇÃO', below: 'ACAO DIGITAL', note: 'normalized equality precedes containment' },
      { above: 'ACAO DIGITAL', below: 'FLORES BRASIL', note: 'full target token precedes distant name' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Accent removal gives the intended technical equivalence.' },
    ],
  },
  {
    id: 'section-variations',
    target: 'SECTION',
    groups: ['small-typo', 'containment', 'distant-names', 'potentially-problematic'],
    candidates: [
      { mark: 'SECTION', expectedMatch: 'exact' },
      { mark: 'SECTON' },
      { mark: 'SECTION CONSULTORIA' },
      { mark: 'SECTION CONSULTORIA EMPRESARIAL INTERNACIONAL' },
      { mark: 'ALPHA DESIGN' },
    ],
    expectedRelations: [
      { above: 'SECTION', below: 'SECTON', note: 'exact precedes one-character deletion' },
      { above: 'SECTON', below: 'SECTION CONSULTORIA', note: 'small typo precedes much longer containment' },
      { above: 'SECTION CONSULTORIA', below: 'ALPHA DESIGN', note: 'contained target token precedes distant name' },
      { above: 'SECTION CONSULTORIA', below: 'SECTION CONSULTORIA EMPRESARIAL INTERNACIONAL', note: 'length difference penalizes the longer expression' },
    ],
    observations: [
      { classification: 'possible-calibration', note: 'Levenshtein increasingly penalizes otherwise exact containment as length grows.' },
    ],
  },
  {
    id: 'master-tech-variations',
    target: 'MASTER TECH',
    groups: ['close-variation', 'token-order', 'shared-word'],
    candidates: [
      { mark: 'MASTER TECH', expectedMatch: 'exact' },
      { mark: 'MASTER TEC' },
      { mark: 'TECH MASTER' },
      { mark: 'MASTER BEAUTY' },
      { mark: 'FLORES BRASIL' },
    ],
    expectedRelations: [
      { above: 'MASTER TECH', below: 'MASTER TEC', note: 'exact precedes close spelling' },
      { above: 'MASTER TEC', below: 'TECH MASTER', note: 'small deletion precedes token reordering' },
      { above: 'TECH MASTER', below: 'FLORES BRASIL', note: 'same tokens reordered precede distant name' },
      { above: 'MASTER BEAUTY', below: 'FLORES BRASIL', note: 'one shared word precedes distant name' },
    ],
    observations: [
      { classification: 'possible-new-metric', note: 'A token-order-aware metric could represent reordered multiword names separately.' },
    ],
  },
  {
    id: 'casa-bella-token-order',
    target: 'CASA BELLA',
    groups: ['token-order', 'shared-word', 'distant-names'],
    candidates: [
      { mark: 'CASA BELLA', expectedMatch: 'exact' },
      { mark: 'BELLA CASA' },
      { mark: 'CASA BONITA' },
      { mark: 'MASTER SOFTWARE' },
    ],
    expectedRelations: [
      { above: 'CASA BELLA', below: 'BELLA CASA', note: 'exact precedes token reordering' },
      { above: 'CASA BONITA', below: 'BELLA CASA', note: 'baseline favors positional character similarity over complete reordered tokens' },
      { above: 'CASA BONITA', below: 'MASTER SOFTWARE', note: 'one shared word precedes distant name' },
    ],
    observations: [
      { classification: 'possible-new-metric', note: 'CASA BONITA outranks BELLA CASA even though the latter contains both target tokens.' },
    ],
  },
  {
    id: 'haus-short-containment',
    target: 'HAUS',
    groups: ['containment', 'close-variation', 'potentially-problematic'],
    candidates: [
      { mark: 'HAUS', expectedMatch: 'exact' },
      { mark: 'HAUS DESIGN' },
      { mark: 'THE HAUS' },
      { mark: 'HOUSE' },
      { mark: 'CASA BONITA' },
    ],
    expectedRelations: [
      { above: 'HAUS', below: 'HAUS DESIGN', note: 'exact precedes longer containment' },
      { above: 'HAUS DESIGN', below: 'CASA BONITA', note: 'contained short target precedes distant name' },
      { above: 'THE HAUS', below: 'CASA BONITA', note: 'contained short target precedes distant name' },
      { above: 'HOUSE', below: 'CASA BONITA', note: 'close spelling precedes distant name' },
    ],
    observations: [
      { classification: 'possible-calibration', note: 'Short tokens can receive maximum containment inside much longer names.' },
    ],
  },
  {
    id: 'compact-segmentation-collision',
    target: 'AB C',
    groups: ['punctuation-spacing', 'potentially-problematic'],
    candidates: [
      { mark: 'AB C', expectedMatch: 'exact' },
      { mark: 'A BC', expectedMatch: 'normalized-exact', note: 'different segmentation with the same compact form' },
      { mark: 'ABC', expectedMatch: 'normalized-exact', note: 'no segmentation with the same compact form' },
      { mark: 'XYZ' },
    ],
    expectedRelations: [
      { above: 'AB C', below: 'A BC', note: 'literal precedes compact collision' },
      { above: 'ABC', below: 'A BC', note: 'equal reserved scores are resolved by Jaro-Winkler and Levenshtein' },
      { above: 'ABC', below: 'XYZ', note: 'compact collision precedes distant text' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'Compact normalization treats distinct token segmentations as normalized exact, while secondary metrics still order those collisions.' },
    ],
  },
  {
    id: 'short-common-token',
    target: 'AI',
    groups: ['containment', 'potentially-problematic', 'distant-names'],
    candidates: [
      { mark: 'AI', expectedMatch: 'exact' },
      { mark: 'AIR' },
      { mark: 'AI SOLUTIONS' },
      { mark: 'ALPHA SYSTEMS' },
      { mark: 'FLORES BRASIL' },
    ],
    expectedRelations: [
      { above: 'AI', below: 'AIR', note: 'exact precedes close short spelling' },
      { above: 'AI', below: 'AI SOLUTIONS', note: 'exact precedes longer containment' },
      { above: 'AI SOLUTIONS', below: 'ALPHA SYSTEMS', note: 'full short token containment precedes partial character resemblance' },
      { above: 'AI SOLUTIONS', below: 'FLORES BRASIL', note: 'full short token containment precedes distant name' },
    ],
    observations: [
      { classification: 'possible-calibration', note: 'A two-character token receives full containment credit in a longer expression.' },
    ],
  },
  {
    id: 'master-common-word',
    target: 'MASTER SOFTWARE',
    groups: ['token-order', 'shared-word', 'potentially-problematic', 'distant-names'],
    candidates: [
      { mark: 'MASTER SOFTWARE', expectedMatch: 'exact' },
      { mark: 'SOFTWARE MASTER' },
      { mark: 'MASTER BEAUTY' },
      { mark: 'MASTER FOOD' },
      { mark: 'ALPHA DIGITAL' },
    ],
    expectedRelations: [
      { above: 'MASTER SOFTWARE', below: 'SOFTWARE MASTER', note: 'exact precedes token reordering' },
      { above: 'MASTER FOOD', below: 'MASTER BEAUTY', note: 'baseline character metrics distinguish candidates sharing the same common word' },
      { above: 'MASTER BEAUTY', below: 'SOFTWARE MASTER', note: 'baseline favors positional character similarity over complete reordered tokens' },
      { above: 'SOFTWARE MASTER', below: 'ALPHA DIGITAL', note: 'complete reordered tokens still precede distant tokens' },
    ],
    observations: [
      { classification: 'possible-new-metric', note: 'Common-word informativeness is not weighted, and MASTER BEAUTY outranks the complete token reordering SOFTWARE MASTER.' },
    ],
  },
  {
    id: 'nova-digital-perfect-reordering',
    target: 'NOVA DIGITAL',
    groups: ['perfect-token-reordering', 'common-shared-token'],
    candidates: [
      { mark: 'NOVA DIGITAL', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'DIGITAL NOVA', expectedTokenCoverage: 1 },
      { mark: 'NOVA BEAUTY' },
      { mark: 'ALPHA FOOD' },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'DIGITAL NOVA', below: 'NOVA BEAUTY', note: 'perfect reordering exceeds one shared token' },
      { above: 'NOVA BEAUTY', below: 'ALPHA FOOD', note: 'one shared token exceeds distant tokens' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Perfect reordering retains full lexical coverage.' },
    ],
  },
  {
    id: 'brasil-prime-perfect-reordering',
    target: 'BRASIL PRIME',
    groups: ['perfect-token-reordering', 'common-shared-token'],
    candidates: [
      { mark: 'BRASIL PRIME', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'PRIME BRASIL', expectedTokenCoverage: 1 },
      { mark: 'BRASIL FOOD' },
      { mark: 'CASA BELLA' },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'PRIME BRASIL', below: 'BRASIL FOOD', note: 'perfect reordering exceeds one shared token' },
      { above: 'BRASIL FOOD', below: 'CASA BELLA', note: 'one shared token exceeds distant tokens' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Perfect reordering is independent of original token positions.' },
    ],
  },
  {
    id: 'alpha-tech-extra-token',
    target: 'ALPHA TECH',
    groups: ['perfect-token-reordering', 'extra-token', 'common-shared-token'],
    candidates: [
      { mark: 'ALPHA TECH', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'TECH ALPHA', expectedTokenCoverage: 1 },
      { mark: 'ALPHA TECH DIGITAL', expectedTokenCoverage: 0.666667 },
      { mark: 'ALPHA FOOD', expectedTokenCoverage: 0.5 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'TECH ALPHA', below: 'ALPHA TECH DIGITAL', note: 'perfect reordering exceeds an extra token' },
      { above: 'ALPHA TECH DIGITAL', below: 'ALPHA FOOD', note: 'two exact tokens with one extra exceed one shared token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'The maximum token count penalizes the extra DIGITAL token.' },
    ],
  },
  {
    id: 'casa-bella-extra-token',
    target: 'CASA BELLA',
    groups: ['perfect-token-reordering', 'extra-token', 'common-shared-token'],
    candidates: [
      { mark: 'CASA BELLA', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'BELLA CASA', expectedTokenCoverage: 1 },
      { mark: 'CASA BELLA DESIGN', expectedTokenCoverage: 0.666667 },
      { mark: 'CASA BONITA', expectedTokenCoverage: 0.666667 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'BELLA CASA', below: 'CASA BELLA DESIGN', note: 'perfect reordering exceeds an extra token' },
      { above: 'BELLA CASA', below: 'CASA BONITA', note: 'complete overlap exceeds one shared and one similar token' },
    ],
    observations: [
      { classification: 'possible-calibration', note: 'CASA BELLA DESIGN ties CASA BONITA at 0.666667 despite different lexical relationships.' },
    ],
  },
  {
    id: 'master-software-extra-token',
    target: 'MASTER SOFTWARE',
    groups: ['perfect-token-reordering', 'extra-token', 'common-shared-token'],
    candidates: [
      { mark: 'MASTER SOFTWARE', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'SOFTWARE MASTER', expectedTokenCoverage: 1 },
      { mark: 'MASTER SOFTWARE BRASIL', expectedTokenCoverage: 0.666667 },
      { mark: 'MASTER BEAUTY', expectedTokenCoverage: 0.5 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'SOFTWARE MASTER', below: 'MASTER SOFTWARE BRASIL', note: 'perfect reordering exceeds an extra token' },
      { above: 'MASTER SOFTWARE BRASIL', below: 'MASTER BEAUTY', note: 'two exact tokens with one extra exceed one shared token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'The denominator distinguishes complete reordering from an added token.' },
    ],
  },
  {
    id: 'three-token-missing-and-reordered',
    target: 'ALPHA BETA GAMMA',
    groups: ['perfect-token-reordering', 'missing-token', 'different-token-count'],
    candidates: [
      { mark: 'ALPHA BETA GAMMA', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'GAMMA ALPHA BETA', expectedTokenCoverage: 1 },
      { mark: 'ALPHA BETA', expectedTokenCoverage: 0.666667 },
      { mark: 'ALPHA', expectedTokenCoverage: 0.333333 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'GAMMA ALPHA BETA', below: 'ALPHA BETA', note: 'perfect reordering exceeds one missing token' },
      { above: 'ALPHA BETA', below: 'ALPHA', note: 'one missing token exceeds two missing tokens' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Coverage decreases proportionally as exact tokens are removed.' },
    ],
  },
  {
    id: 'master-software-missing-token',
    target: 'MASTER SOFTWARE',
    groups: ['perfect-token-reordering', 'missing-token'],
    candidates: [
      { mark: 'MASTER SOFTWARE', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'SOFTWARE MASTER', expectedTokenCoverage: 1 },
      { mark: 'SOFTWARE', expectedTokenCoverage: 0.5 },
      { mark: 'MASTER', expectedTokenCoverage: 0.5 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'SOFTWARE MASTER', below: 'SOFTWARE', note: 'perfect reordering exceeds one missing token' },
      { above: 'SOFTWARE MASTER', below: 'MASTER', note: 'perfect reordering exceeds one missing token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Either missing token produces the same count penalty.' },
    ],
  },
  {
    id: 'digital-prime-token-typo',
    target: 'DIGITAL PRIME',
    groups: ['perfect-token-reordering', 'token-typo', 'common-shared-token'],
    candidates: [
      { mark: 'DIGITAL PRIME', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'PRIME DIGITAL', expectedTokenCoverage: 1 },
      { mark: 'DIGITAL PRME', expectedTokenCoverage: 0.9 },
      { mark: 'DIGITAL BEAUTY' },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'PRIME DIGITAL', below: 'DIGITAL PRME', note: 'perfect tokens exceed one-character typo' },
      { above: 'DIGITAL PRME', below: 'DIGITAL BEAUTY', note: 'small typo exceeds one shared token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Token-level Levenshtein preserves high coverage for PRME.' },
    ],
  },
  {
    id: 'section-business-token-typo',
    target: 'SECTION BUSINESS',
    groups: ['perfect-token-reordering', 'token-typo', 'missing-token'],
    candidates: [
      { mark: 'SECTION BUSINESS', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'BUSINESS SECTION', expectedTokenCoverage: 1 },
      { mark: 'SECTON BUSINESS', expectedTokenCoverage: 0.928571 },
      { mark: 'SECTION', expectedTokenCoverage: 0.5 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'BUSINESS SECTION', below: 'SECTON BUSINESS', note: 'perfect tokens exceed one-character deletion' },
      { above: 'SECTON BUSINESS', below: 'SECTION', note: 'small typo exceeds one missing token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'A one-character deletion remains close without becoming exact.' },
    ],
  },
  {
    id: 'short-two-character-tokens',
    target: 'AB CD',
    groups: ['perfect-token-reordering', 'short-token'],
    candidates: [
      { mark: 'AB CD', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'CD AB', expectedTokenCoverage: 1 },
      { mark: 'AB C', expectedTokenCoverage: 0.75 },
      { mark: 'AC CD', expectedTokenCoverage: 0.75 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'CD AB', below: 'AB C', note: 'perfect reordering exceeds one short-token edit' },
      { above: 'CD AB', below: 'AC CD', note: 'perfect reordering exceeds one short-token edit' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'One edit in a two-character token still yields total coverage 0.75.' },
    ],
  },
  {
    id: 'single-character-tokens',
    target: 'A B',
    groups: ['perfect-token-reordering', 'short-token', 'ambiguous-tokenization'],
    candidates: [
      { mark: 'A B', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'B A', expectedTokenCoverage: 1 },
      { mark: 'A C', expectedTokenCoverage: 0.5 },
      { mark: 'AB', expectedTokenCoverage: 0.25 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'B A', below: 'A C', note: 'perfect reordering exceeds one changed single-character token' },
      { above: 'A C', below: 'AB', note: 'one exact token exceeds merged tokenization' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'Single-character edits move coverage in large 0.5 increments.' },
    ],
  },
  {
    id: 'five-and-six-token-counts',
    target: 'ALPHA BETA GAMMA DELTA EPSILON',
    groups: ['perfect-token-reordering', 'different-token-count', 'many-tokens'],
    candidates: [
      { mark: 'ALPHA BETA GAMMA DELTA EPSILON', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'EPSILON DELTA GAMMA BETA ALPHA', expectedTokenCoverage: 1 },
      { mark: 'ALPHA BETA GAMMA DELTA EPSILON ZETA', expectedTokenCoverage: 0.833333 },
      { mark: 'ALPHA BETA GAMMA', expectedTokenCoverage: 0.6 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'EPSILON DELTA GAMMA BETA ALPHA', below: 'ALPHA BETA GAMMA DELTA EPSILON ZETA', note: 'perfect reordering exceeds one extra token' },
      { above: 'ALPHA BETA GAMMA DELTA EPSILON ZETA', below: 'ALPHA BETA GAMMA', note: 'one extra token exceeds two missing tokens' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Five-to-six-token cases remain deterministic with proportional penalties.' },
    ],
  },
  {
    id: 'repeated-alpha-tokens',
    target: 'ALPHA ALPHA',
    groups: ['repeated-token', 'different-token-count'],
    candidates: [
      { mark: 'ALPHA ALPHA', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'ALPHA', expectedTokenCoverage: 0.5 },
      { mark: 'ALPHA ALPHA ALPHA', expectedTokenCoverage: 0.666667 },
      { mark: 'ALPHA BETA' },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'ALPHA ALPHA', below: 'ALPHA ALPHA ALPHA', note: 'exact multiplicity exceeds one extra repetition' },
      { above: 'ALPHA ALPHA ALPHA', below: 'ALPHA', note: 'two matched occurrences exceed one matched occurrence' },
    ],
    observations: [
      { classification: 'possible-calibration', note: 'ALPHA BETA receives partial edit credit for the second repeated ALPHA.' },
    ],
  },
  {
    id: 'repeated-tech-brasil-tokens',
    target: 'TECH TECH BRASIL',
    groups: ['perfect-token-reordering', 'repeated-token', 'missing-token'],
    candidates: [
      { mark: 'TECH TECH BRASIL', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'BRASIL TECH TECH', expectedTokenCoverage: 1 },
      { mark: 'TECH BRASIL', expectedTokenCoverage: 0.666667 },
      { mark: 'TECH TECH', expectedTokenCoverage: 0.666667 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'BRASIL TECH TECH', below: 'TECH BRASIL', note: 'all repeated tokens exceed one missing occurrence' },
      { above: 'BRASIL TECH TECH', below: 'TECH TECH', note: 'all repeated tokens exceed one missing distinct token' },
    ],
    observations: [
      { classification: 'expected-behavior', note: 'Each repeated occurrence is matched at most once.' },
    ],
  },
  {
    id: 'chat-gpt-ambiguous-tokenization',
    target: 'CHAT GPT',
    groups: ['perfect-token-reordering', 'extra-token', 'ambiguous-tokenization'],
    candidates: [
      { mark: 'CHAT GPT', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'GPT CHAT', expectedTokenCoverage: 1 },
      { mark: 'CHAT GPT PLUS', expectedTokenCoverage: 0.666667 },
      { mark: 'CHATGPT', expectedTokenCoverage: 0.285714 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'GPT CHAT', below: 'CHAT GPT PLUS', note: 'perfect reordering exceeds an extra token' },
      { above: 'CHAT GPT PLUS', below: 'CHATGPT', note: 'two exact tokens exceed merged tokenization' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'CHATGPT is not treated as token-equivalent to CHAT GPT.' },
    ],
  },
  {
    id: 'xp-to-ambiguous-tokenization',
    target: 'XP TO',
    groups: ['perfect-token-reordering', 'short-token', 'ambiguous-tokenization'],
    candidates: [
      { mark: 'XP TO', expectedMatch: 'exact', expectedTokenCoverage: 1 },
      { mark: 'TO XP', expectedTokenCoverage: 1 },
      { mark: 'XP TOP' },
      { mark: 'XPTO', expectedTokenCoverage: 0.25 },
    ],
    expectedRelations: [],
    expectedTokenCoverageRelations: [
      { above: 'TO XP', below: 'XP TOP', note: 'perfect reordering exceeds one short-token insertion' },
      { above: 'XP TOP', below: 'XPTO', note: 'separate similar tokens exceed merged tokenization' },
    ],
    observations: [
      { classification: 'known-limitation', note: 'Merged XPTO receives low coverage because compact form is intentionally ignored.' },
    ],
  },
];
