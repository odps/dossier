import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { breakdownOf } from "@/lib/fit";
import { byBestFit, coverageOf } from "@/lib/posting-coverage";
import { prisma } from "@/lib/prisma";
import { oddsOf } from "@/lib/scoring/options";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Gives candidates kept before coverage (E32-2) theirs: the best of their
 * postings' kept scores. One whose scores have no breakdown keeps 0 of 0.
 * (Xperia fork) And those kept before odds theirs, worked out from the same.
 * Safe to run again; at start, and after an import.
 */
export async function fillCandidateCoverage(db: Db = prisma): Promise<number> {
  const candidates = await db.agentCandidate.findMany({ where: { OR: [{ requirements: 0 }, { odds: null, skipReason: null, status: { not: "DISMISSED" } }] }, select: { id: true, source: true, externalId: true, requirements: true } });
  let filled = 0;
  for (let start = 0; start < candidates.length; start += 500) {
    const chunk = candidates.slice(start, start + 500);
    const scores = await db.postingScore.findMany({ where: { externalId: { in: chunk.map((candidate) => candidate.externalId) } }, select: { source: true, externalId: true, breakdown: true } });
    for (const candidate of chunk) {
      const best = scores
        .filter((score) => score.source === candidate.source && score.externalId === candidate.externalId)
        .map((score) => breakdownOf(score.breakdown))
        .map((breakdown) => ({ coverage: coverageOf({ breakdown }), odds: oddsOf(breakdown)?.score ?? null, at: 0 }))
        .toSorted(byBestFit)[0];
      if (!best || best.coverage.total === 0 || (candidate.requirements > 0 && best.odds === null)) continue;
      const { hit, total, mustMissing } = best.coverage;
      await db.agentCandidate.update({ where: { id: candidate.id }, data: { odds: best.odds, ...(candidate.requirements === 0 ? { covered: hit, requirements: total, mustMissing } : {}) } });
      filled += 1;
    }
  }
  return filled;
}
