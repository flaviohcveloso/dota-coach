import { describe, expect, it } from "vitest";
import { analyzeMatch } from "@/lib/analysis/analyze";
import { normalizeMatch } from "@/lib/analysis/normalize";
import { generateCoachReport } from "@/lib/coach/report";
import { syntheticConstants, syntheticMatch } from "./fixtures/synthetic";

describe("coach report without an LLM key (rule-based fallback)", () => {
  it("builds a grounded report from findings only", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const c = syntheticConstants();
    const a = analyzeMatch(normalizeMatch(syntheticMatch(), c), 0, c, null);
    const r = await generateCoachReport(a, null, Object.values(c.heroes).map((h) => h.localized_name));
    expect(r.model).toBeNull();
    expect(r.takeaway.score).toBe(a.overview.score);
    expect(r.wentWrong.length).toBeGreaterThan(0);
    expect(r.wentWrong.length).toBeLessThanOrEqual(3);
    for (const p of [...r.wentWrong, ...r.didWell]) expect(p.findingIds.length).toBeGreaterThan(0);
    expect(r.assignment.successMetric.description.length).toBeGreaterThan(5);
    expect(r.grounding.removedClaims).toEqual([]);
  });
});
