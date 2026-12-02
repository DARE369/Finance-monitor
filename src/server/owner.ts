import type { PrismaClient } from "@/generated/prisma/client";
import { db } from "./db";

export interface Owner {
  id: string;
  displayName: string;
  timezone: string;
}

/**
 * The single owner of this private app (D24: authentication is deferred).
 *
 * EVERY server-side data access must obtain the user through this function and scope queries by the
 * returned id. When real authentication is added, only this function changes (resolve the user from
 * the session instead of auto-creating one).
 */
export async function getOwner(client: PrismaClient = db()): Promise<Owner> {
  const existing = await client.user.findFirst();
  if (existing) return toOwner(existing);
  try {
    const created = await client.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: "owner@local.invalid",
          passwordHash: "!", // unusable on purpose: there is no login
          displayName: "Owner",
        },
      });
      await tx.settings.create({ data: { userId: user.id } });
      return user;
    });
    return toOwner(created);
  } catch (e) {
    // Two requests raced; the single-owner unique constraint rejected the second. Use the winner.
    const winner = await client.user.findFirst();
    if (winner) return toOwner(winner);
    throw e;
  }
}

function toOwner(u: { id: string; displayName: string; timezone: string }): Owner {
  return { id: u.id, displayName: u.displayName, timezone: u.timezone };
}
