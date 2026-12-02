import type { PrismaClient } from "@/generated/prisma/client";
import { flattenSeed } from "@/domain/categories/seed";

/** Idempotently create the default category tree for a user. Existing rows (matched by systemKey) are left untouched, so user edits survive. */
export async function seedDefaultCategories(client: PrismaClient, userId: string): Promise<{ created: number }> {
  return client.$transaction(async (tx) => {
    const ids = new Map<string, string>();
    let created = 0;
    for (const f of flattenSeed()) {
      const existing = await tx.category.findUnique({ where: { userId_systemKey: { userId, systemKey: f.systemKey } } });
      if (existing) {
        ids.set(f.systemKey, existing.id);
        continue;
      }
      const row = await tx.category.create({
        data: {
          userId,
          name: f.name,
          kind: f.kind,
          systemKey: f.systemKey,
          sortOrder: f.sortOrder,
          parentId: f.parentKey ? (ids.get(f.parentKey) ?? null) : null,
        },
      });
      ids.set(f.systemKey, row.id);
      created++;
    }
    return { created };
  });
}
