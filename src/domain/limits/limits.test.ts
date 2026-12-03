import { describe, expect, it } from "vitest";
import { breaches, limitState } from "./limits";
import { naira } from "../money/money";

describe("limitState (docs/04 §7 table)", () => {
  const L = naira(5_000);
  it.each([
    [0, "ok"], [naira(2_499), "ok"], [naira(2_500), "notice"], [naira(3_999), "notice"],
    [naira(4_000), "warning"], [naira(4_999), "warning"], [naira(5_000), "restricted"], [naira(5_001), "exceeded"],
  ] as const)("used %i → %s", (used, state) => expect(limitState(used, L)).toBe(state));
  it("respects custom thresholds", () => {
    expect(limitState(60, 100, { notice: 60, warning: 90 })).toBe("notice");
    expect(limitState(90, 100, { notice: 60, warning: 90 })).toBe("warning");
  });
  it("a zero limit allows nothing", () => {
    expect(limitState(0, 0)).toBe("restricted");
    expect(limitState(1, 0)).toBe("exceeded");
  });
});

describe("breaches", () => {
  it("reports only rules the spend would push past 100%, and each rule once", () => {
    const b = breaches([
      { id: "d", label: "Daily", limit: naira(5_000), used: naira(4_000), proposed: naira(3_000) },
      { id: "w", label: "Weekly", limit: naira(40_000), used: naira(4_000), proposed: naira(3_000) },
      { id: "c", label: "Eating out", limit: naira(7_000), used: naira(4_000), proposed: naira(3_000) },
    ]);
    expect(b).toEqual([{ id: "d", label: "Daily", limit: naira(5_000), usedAfter: naira(7_000), over: naira(2_000) }]);
  });
  it("reaching exactly 100% is not a breach; untouched rules are ignored", () => {
    expect(breaches([{ id: "d", label: "Daily", limit: 5_000, used: 2_000, proposed: 3_000 }])).toEqual([]);
    expect(breaches([{ id: "d", label: "Daily", limit: 100, used: 500, proposed: 0 }])).toEqual([]);
  });
});
