import { afterAll, describe, expect, it } from 'vitest';

import {
  normalizeTrademarkName,
  rankTrademarkResults,
  tokenCoverageSimilarity,
  type ExecutedTrademarkResult,
} from '../../../src/index.js';
import { trademarkSimilarityBenchmarkCases } from './similarity-ranking-benchmark.cases.js';

const reportLines: string[] = [];

const executedResult = (
  processNumber: string,
  mark: string,
): ExecutedTrademarkResult => ({
  processNumber,
  priority: '',
  mark,
  status: '',
  holder: '',
  class: '',
  origins: [],
});

const candidatePairCount = trademarkSimilarityBenchmarkCases.reduce(
  (total, benchmarkCase) => total + benchmarkCase.candidates.length,
  0,
);
const orderRelationCount = trademarkSimilarityBenchmarkCases.reduce(
  (total, benchmarkCase) => total + benchmarkCase.expectedRelations.length,
  0,
);
const tokenCoverageRelationCount = trademarkSimilarityBenchmarkCases.reduce(
  (total, benchmarkCase) =>
    total + (benchmarkCase.expectedTokenCoverageRelations?.length ?? 0),
  0,
);

const tokenCoverageForMarks = (target: string, candidate: string) =>
  tokenCoverageSimilarity(
    normalizeTrademarkName(target).tokens,
    normalizeTrademarkName(candidate).tokens,
  );

describe('offline trademark similarity benchmark', () => {
  it('contains a representative evaluation set', () => {
    const groups = new Set(
      trademarkSimilarityBenchmarkCases.flatMap(
        (benchmarkCase) => benchmarkCase.groups,
      ),
    );
    const classifications = new Set(
      trademarkSimilarityBenchmarkCases.flatMap((benchmarkCase) =>
        benchmarkCase.observations.map(
          (observation) => observation.classification,
        ),
      ),
    );

    expect(trademarkSimilarityBenchmarkCases).toHaveLength(30);
    expect(candidatePairCount).toBeGreaterThanOrEqual(100);
    expect(candidatePairCount).toBeLessThanOrEqual(140);
    expect(orderRelationCount).toBe(51);
    expect(tokenCoverageRelationCount).toBe(32);
    expect(groups).toHaveLength(20);
    expect(classifications).toEqual(
      new Set([
        'expected-behavior',
        'known-limitation',
        'possible-calibration',
        'possible-new-metric',
      ]),
    );
  });

  for (const [caseIndex, benchmarkCase] of trademarkSimilarityBenchmarkCases.entries()) {
    it(`${benchmarkCase.id}: preserves declared baseline relations`, () => {
      const ranking = rankTrademarkResults({
        targetMark: benchmarkCase.target,
        results: benchmarkCase.candidates.map((candidate, candidateIndex) =>
          executedResult(
            String(900_000_000 + caseIndex * 100 + candidateIndex),
            candidate.mark,
          ),
        ),
      });
      const byMark = new Map(
        ranking.results.map((ranked, index) => [
          ranked.result.mark,
          { ...ranked, position: index },
        ]),
      );

      expect(ranking.results).toHaveLength(benchmarkCase.candidates.length);
      for (const ranked of ranking.results) {
        const tokenCoverage = tokenCoverageForMarks(
          benchmarkCase.target,
          ranked.result.mark,
        );
        expect(ranked.score).toBeGreaterThanOrEqual(0);
        expect(ranked.score).toBeLessThanOrEqual(100);
        expect(tokenCoverage).toBeGreaterThanOrEqual(0);
        expect(tokenCoverage).toBeLessThanOrEqual(1);
        for (const metric of [
          ranked.metrics.containment,
          ranked.metrics.editSimilarity,
          ranked.metrics.jaroWinkler,
          ranked.metrics.tokenSimilarity,
        ]) {
          expect(metric).toBeGreaterThanOrEqual(0);
          expect(metric).toBeLessThanOrEqual(1);
        }
      }

      for (const candidate of benchmarkCase.candidates) {
        const ranked = byMark.get(candidate.mark);
        expect(ranked, `missing candidate ${candidate.mark}`).toBeDefined();
        if (candidate.expectedMatch === 'exact') {
          expect(ranked).toMatchObject({
            score: 100,
            metrics: { exactMatch: true, normalizedExactMatch: true },
          });
        }
        if (candidate.expectedMatch === 'normalized-exact') {
          expect(ranked).toMatchObject({
            score: 98,
            metrics: { exactMatch: false, normalizedExactMatch: true },
          });
        }
        if (candidate.expectedTokenCoverage !== undefined) {
          expect(
            tokenCoverageForMarks(benchmarkCase.target, candidate.mark),
          ).toBe(candidate.expectedTokenCoverage);
        }
      }

      for (const relation of benchmarkCase.expectedRelations) {
        const above = byMark.get(relation.above);
        const below = byMark.get(relation.below);
        expect(above, `missing upper candidate ${relation.above}`).toBeDefined();
        expect(below, `missing lower candidate ${relation.below}`).toBeDefined();
        expect(
          above!.position,
          `${relation.above} should rank above ${relation.below}: ${relation.note}`,
        ).toBeLessThan(below!.position);
      }

      for (const relation of
        benchmarkCase.expectedTokenCoverageRelations ?? []) {
        const above = tokenCoverageForMarks(
          benchmarkCase.target,
          relation.above,
        );
        const below = tokenCoverageForMarks(
          benchmarkCase.target,
          relation.below,
        );
        expect(
          above,
          `${relation.above} should have greater token coverage than ${relation.below}: ${relation.note}`,
        ).toBeGreaterThan(below);
      }

      reportLines.push('', `TARGET: ${benchmarkCase.target} [${benchmarkCase.groups.join(', ')}]`);
      for (const [index, ranked] of ranking.results.entries()) {
        const tokenCoverage = tokenCoverageForMarks(
          benchmarkCase.target,
          ranked.result.mark,
        );
        reportLines.push(
          `${String(index + 1).padStart(2, ' ')}. ${ranked.result.mark.padEnd(48, ' ')} score=${ranked.score.toFixed(2).padStart(6, ' ')} tokenCoverage=${tokenCoverage.toFixed(6)}`,
        );
      }
      for (const observation of benchmarkCase.observations) {
        reportLines.push(
          `    [${observation.classification}] ${observation.note}`,
        );
      }
    });
  }

  it('token coverage distinguishes reordered tokens from one shared token', () => {
    const comparisons = [
      {
        target: 'ALPHA TECH',
        reordered: 'TECH ALPHA',
        partial: 'ALPHA FOOD',
      },
      {
        target: 'CASA BELLA',
        reordered: 'BELLA CASA',
        partial: 'CASA BONITA',
      },
      {
        target: 'MASTER SOFTWARE',
        reordered: 'SOFTWARE MASTER',
        partial: 'MASTER BEAUTY',
      },
    ];

    for (const comparison of comparisons) {
      const reorderedCoverage = tokenCoverageForMarks(
        comparison.target,
        comparison.reordered,
      );
      const partialCoverage = tokenCoverageForMarks(
        comparison.target,
        comparison.partial,
      );

      expect(reorderedCoverage).toBe(1);
      expect(reorderedCoverage).toBeGreaterThan(partialCoverage);
    }
  });

  afterAll(() => {
    console.log(
      [
        `OFFLINE SIMILARITY BENCHMARK: ${trademarkSimilarityBenchmarkCases.length} cases, ${candidatePairCount} target/candidate pairs, ${orderRelationCount} order relations`,
        `TOKEN COVERAGE DIAGNOSTIC: ${tokenCoverageRelationCount} isolated relations`,
        ...reportLines,
      ].join('\n'),
    );
  });
});
