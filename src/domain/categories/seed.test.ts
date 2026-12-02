import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, flattenSeed } from "./seed";

describe("default categories (spec §3.3)", () => {
  it("has the 15 main categories from the spec", () => {
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toEqual([
      "Housing", "Food", "Transportation", "Utilities", "Communication", "Personal care", "Health",
      "Entertainment", "Shopping", "Family and support", "Education", "Subscriptions",
      "Financial obligations", "Savings", "Miscellaneous",
    ]);
  });
  it("has unique system keys and unique names within a parent", () => {
    const flat = flattenSeed();
    expect(new Set(flat.map((f) => f.systemKey)).size).toBe(flat.length);
    for (const p of DEFAULT_CATEGORIES) expect(new Set(p.children.map((c) => c.name)).size).toBe(p.children.length);
  });
  it("lists every parent before its children and references real parents", () => {
    const seen = new Set<string>();
    for (const f of flattenSeed()) {
      if (f.parentKey) expect(seen.has(f.parentKey)).toBe(true);
      seen.add(f.systemKey);
    }
  });
  it("keeps essentials (food, health, housing) restrict-safe and savings/obligations classified", () => {
    const by = Object.fromEntries(flattenSeed().map((f) => [f.systemKey, f.kind]));
    expect(by["housing.rent"]).toBe("essential");
    expect(by["food.groceries"]).toBe("essential");
    expect(by["food.eating-out"]).toBe("discretionary");
    expect(by["health.medication"]).toBe("essential");
    expect(by["savings.emergency-fund"]).toBe("savings");
    expect(by["financial-obligations.interest"]).toBe("obligation");
  });
});
