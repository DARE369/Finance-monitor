/** Default category tree from spec §3.3. Editable by the user after seeding (create/rename/merge/deactivate). */

export type CategoryKind = "essential" | "discretionary" | "savings" | "obligation";

export interface SeedCategory {
  key: string;
  name: string;
  kind: CategoryKind;
  children: { key: string; name: string; kind?: CategoryKind }[];
}

const c = (key: string, name: string, kind?: CategoryKind) => ({ key, name, ...(kind ? { kind } : {}) });

export const DEFAULT_CATEGORIES: readonly SeedCategory[] = [
  { key: "housing", name: "Housing", kind: "essential", children: [c("rent", "Rent"), c("maintenance", "Maintenance"), c("repairs", "Repairs")] },
  {
    key: "food",
    name: "Food",
    kind: "essential",
    children: [c("groceries", "Groceries"), c("eating-out", "Eating out", "discretionary"), c("snacks", "Snacks", "discretionary"), c("delivery", "Delivery", "discretionary")],
  },
  {
    key: "transportation",
    name: "Transportation",
    kind: "essential",
    children: [c("fuel", "Fuel"), c("public-transport", "Public transport"), c("rides", "Rides", "discretionary"), c("vehicle-maintenance", "Maintenance")],
  },
  { key: "utilities", name: "Utilities", kind: "essential", children: [c("electricity", "Electricity"), c("water", "Water"), c("internet", "Internet")] },
  { key: "communication", name: "Communication", kind: "essential", children: [c("airtime", "Airtime"), c("mobile-data", "Mobile data")] },
  {
    key: "personal-care",
    name: "Personal care",
    kind: "discretionary",
    children: [c("haircuts", "Haircuts"), c("toiletries", "Toiletries", "essential"), c("grooming", "Grooming")],
  },
  { key: "health", name: "Health", kind: "essential", children: [c("medication", "Medication"), c("consultations", "Consultations"), c("medical-expenses", "Medical expenses")] },
  { key: "entertainment", name: "Entertainment", kind: "discretionary", children: [c("outings", "Outings"), c("movies", "Movies"), c("recreation", "Recreation")] },
  { key: "shopping", name: "Shopping", kind: "discretionary", children: [c("clothing", "Clothing"), c("electronics", "Electronics"), c("accessories", "Accessories")] },
  { key: "family-support", name: "Family and support", kind: "discretionary", children: [c("gifts", "Gifts"), c("family-assistance", "Family assistance")] },
  { key: "education", name: "Education", kind: "discretionary", children: [c("courses", "Courses"), c("books", "Books"), c("tuition", "Tuition", "essential")] },
  { key: "subscriptions", name: "Subscriptions", kind: "discretionary", children: [c("software", "Software"), c("streaming", "Streaming"), c("memberships", "Memberships")] },
  {
    key: "financial-obligations",
    name: "Financial obligations",
    kind: "obligation",
    children: [c("loan-repayments", "Loan repayments"), c("interest", "Interest"), c("fees", "Fees")],
  },
  { key: "savings", name: "Savings", kind: "savings", children: [c("emergency-fund", "Emergency fund"), c("personal-goals", "Personal goals")] },
  { key: "miscellaneous", name: "Miscellaneous", kind: "discretionary", children: [c("unclassified", "Unclassified")] },
];

/** Stable identity for seeded rows: "housing" for a parent, "housing.rent" for a child. */
export function flattenSeed(): { systemKey: string; name: string; kind: CategoryKind; parentKey: string | null; sortOrder: number }[] {
  const out: { systemKey: string; name: string; kind: CategoryKind; parentKey: string | null; sortOrder: number }[] = [];
  DEFAULT_CATEGORIES.forEach((p, pi) => {
    out.push({ systemKey: p.key, name: p.name, kind: p.kind, parentKey: null, sortOrder: pi * 100 });
    p.children.forEach((ch, ci) => {
      out.push({ systemKey: `${p.key}.${ch.key}`, name: ch.name, kind: ch.kind ?? p.kind, parentKey: p.key, sortOrder: pi * 100 + ci + 1 });
    });
  });
  return out;
}
