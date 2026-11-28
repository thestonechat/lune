/** The payment policy the agent relies on: what the AI key may send alone, and what it never can. */
import { expect, spyOn, test } from "bun:test";
import type { Counterparty, Money } from "@lune/core/contracts";
import { asSolanaAddress } from "@lune/core/types";
import { mockWallet } from "./mock";

// The mock wallet prices its tSOL from the live market; without the network it simply has no price.
spyOn(globalThis, "fetch").mockRejectedValue(new Error("tests run offline"));

const USER = "00000000-0000-4000-8000-0000000000ff";
const stranger: Counterparty = { address: asSolanaAddress("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"), name: null, contactId: null };

async function pay(to: Counterparty, dollars: number) {
  const { balance } = await mockWallet.getOverview(USER);
  const amount: Money = { token: balance.token, amount: String(dollars * 10 ** balance.token.decimals) };
  return mockWallet.pay(USER, { to, amount, memo: null, idempotencyKey: crypto.randomUUID() });
}

async function nika(): Promise<Counterparty> {
  const [contact] = await mockWallet.listContacts(USER);
  const address = contact?.addresses[0];
  if (!contact || !address) throw new Error("the mock wallet has no contacts");
  return { address, name: contact.name, contactId: contact.id };
}

test("a saved contact within the cap is paid by the AI key", async () => {
  const outcome = await pay(await nika(), 20);
  expect(outcome.kind === "executed" && outcome.tx.status).toBe("confirmed");
});

test("a saved contact over the cap needs the owner", async () => {
  expect((await pay(await nika(), 45)).kind).toBe("approval_required");
});

test("an address that is not a saved contact is never paid by the AI key, even within the cap", async () => {
  const outcome = await pay(stranger, 5);
  expect(outcome.kind).toBe("approval_required");
});

test("claiming a contact id does not make a stranger's address a contact", async () => {
  const { contactId, name } = await nika();
  expect((await pay({ ...stranger, contactId, name }, 5)).kind).toBe("approval_required");
});

test("a stranger over the cap is rejected by the chain's spend limit, nothing confirmed", async () => {
  const outcome = await pay(stranger, 142.5);
  expect(outcome.kind === "executed" && outcome.tx).toMatchObject({ status: "failed", blockedByChain: true });
});

test("more than the wallet holds is blocked by Lune without a transaction", async () => {
  expect((await pay(await nika(), 500)).kind).toBe("blocked");
});
