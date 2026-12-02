"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { db } from "@/server/db";
import { ensureReady } from "@/server/bootstrap";
import { createAccount, createTransaction, LedgerInputError, voidTransaction, type TransactionInput } from "@/server/ledger";
import { MoneyError, parseNairaToKobo } from "@/domain/money/money";

function message(e: unknown): string {
  if (e instanceof LedgerInputError || e instanceof MoneyError) return e.message;
  if (e instanceof ZodError) return e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
  console.error(e);
  return "Something went wrong. Nothing was saved.";
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function back(path: string, error?: string): never {
  redirect(error ? `${path}?error=${encodeURIComponent(error)}` : path);
}

export async function createAccountAction(form: FormData) {
  let error: string | undefined;
  try {
    const owner = await ensureReady();
    await createAccount(db(), owner.id, {
      name: str(form, "name"),
      type: str(form, "type") as "bank",
      openingBalanceMinor: parseNairaToKobo(str(form, "opening") || "0"),
      openingBalanceDate: str(form, "date"),
    });
    revalidatePath("/", "layout");
  } catch (e) {
    error = message(e);
  }
  back("/accounts", error);
}

export async function createTransactionAction(form: FormData) {
  let error: string | undefined;
  try {
    const owner = await ensureReady();
    const type = str(form, "type");
    const amount = parseNairaToKobo(str(form, "amount"));
    const common = {
      txnDate: str(form, "date"),
      amountMinor: amount,
      accountId: str(form, "account"),
      description: str(form, "description") || undefined,
      status: (str(form, "status") || "settled") as "settled" | "pending",
    };
    let input: TransactionInput;
    if (type === "income") input = { ...common, type };
    else if (type === "transfer") input = { ...common, type, counterpartyAccountId: str(form, "toAccount") };
    else if (type === "expense" || type === "refund") {
      const cat1 = str(form, "category");
      const cat2 = str(form, "category2");
      const part2 = cat2 ? parseNairaToKobo(str(form, "amount2") || "0") : 0;
      if (cat2 && (part2 <= 0 || part2 >= amount)) throw new LedgerInputError("the second split amount must be more than 0 and less than the total");
      const splits = cat2 ? [{ categoryId: cat1, amountMinor: amount - part2 }, { categoryId: cat2, amountMinor: part2 }] : [{ categoryId: cat1, amountMinor: amount }];
      input = { ...common, type, splits };
    } else throw new LedgerInputError("choose a transaction type");
    await createTransaction(db(), owner.id, input);
    revalidatePath("/", "layout");
  } catch (e) {
    error = message(e);
  }
  back("/transactions", error);
}

export async function voidTransactionAction(form: FormData) {
  let error: string | undefined;
  try {
    const owner = await ensureReady();
    await voidTransaction(db(), owner.id, str(form, "id"), str(form, "reason"));
    revalidatePath("/", "layout");
  } catch (e) {
    error = message(e);
  }
  back("/transactions", error);
}
