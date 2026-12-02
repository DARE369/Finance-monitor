/** Integration: owner bootstrap + category seeding. Needs an EMPTY database: TEST_DATABASE_URL=... pnpm test */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "../src/generated/prisma/client";
import { getOwner } from "../src/server/owner";
import { seedDefaultCategories } from "../src/server/categories";
import { flattenSeed } from "../src/domain/categories/seed";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("owner bootstrap and category seed", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const dir = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
    for (const name of readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort()) {
      await admin.query(readFileSync(`${dir}${name}/migration.sql`, "utf8"));
    }
    await admin.end();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("creates exactly one owner (with settings) even under concurrent first requests", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => getOwner(prisma)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.settings.count()).toBe(1);
    expect(results[0]!.timezone).toBe("Africa/Lagos");
  });

  it("seeds the default categories once and is idempotent", async () => {
    const owner = await getOwner(prisma);
    const first = await seedDefaultCategories(prisma, owner.id);
    expect(first.created).toBe(flattenSeed().length);
    const again = await seedDefaultCategories(prisma, owner.id);
    expect(again.created).toBe(0);
    expect(await prisma.category.count()).toBe(flattenSeed().length);
  });

  it("builds a proper tree and preserves user edits on re-seed", async () => {
    const owner = await getOwner(prisma);
    const rent = await prisma.category.findFirstOrThrow({ where: { userId: owner.id, systemKey: "housing.rent" }, include: { parent: true } });
    expect(rent.parent?.name).toBe("Housing");
    await prisma.category.update({ where: { id: rent.id }, data: { name: "Apartment rent" } });
    await seedDefaultCategories(prisma, owner.id);
    expect((await prisma.category.findUniqueOrThrow({ where: { id: rent.id } })).name).toBe("Apartment rent");
  });
});
