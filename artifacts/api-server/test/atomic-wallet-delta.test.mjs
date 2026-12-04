import test from "node:test";
import assert from "node:assert/strict";
import { applyAtomicWalletDelta } from "../src/lib/atomic-wallet-delta.mjs";

test("wallet debit uses an atomic sufficient-balance condition", async () => {
  let update;
  const collection = {
    async updateOne(filter, change) {
      update = { filter, change };
      return { matchedCount: 1 };
    },
  };

  const applied = await applyAtomicWalletDelta(
    collection,
    "customer-1",
    -25,
    { amount: -25, type: "debit" },
  );

  assert.equal(applied, true);
  assert.deepEqual(update.filter, { _id: "customer-1", walletBalance: { $gte: 25 } });
  assert.deepEqual(update.change.$inc, { walletBalance: -25 });
  assert.deepEqual(update.change.$push.walletTransactions, { amount: -25, type: "debit" });
});

test("wallet debit reports when the sufficient-balance condition does not match", async () => {
  let update;
  const collection = {
    async updateOne(filter, change) {
      update = { filter, change };
      return { matchedCount: 0 };
    },
  };

  const applied = await applyAtomicWalletDelta(
    collection,
    "customer-1",
    -25,
    { amount: -25, type: "debit" },
  );

  assert.equal(applied, false);
  assert.deepEqual(update.filter.walletBalance, { $gte: 25 });
});

test("wallet credit remains atomic and does not add a debit guard", async () => {
  let update;
  const collection = {
    async updateOne(filter, change) {
      update = { filter, change };
      return { matchedCount: 1 };
    },
  };

  const applied = await applyAtomicWalletDelta(
    collection,
    "customer-1",
    10,
    { amount: 10, type: "credit" },
  );

  assert.equal(applied, true);
  assert.deepEqual(update.filter, { _id: "customer-1" });
  assert.deepEqual(update.change.$inc, { walletBalance: 10 });
});
