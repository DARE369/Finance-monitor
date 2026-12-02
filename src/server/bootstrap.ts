import { db } from "./db";
import { getOwner, type Owner } from "./owner";
import { seedDefaultCategories } from "./categories";

/** First-run setup: make sure the owner exists and the default categories are seeded (idempotent, cheap). */
export async function ensureReady(): Promise<Owner> {
  const client = db();
  const owner = await getOwner(client);
  if ((await client.category.count({ where: { userId: owner.id } })) === 0) {
    await seedDefaultCategories(client, owner.id);
  }
  return owner;
}
