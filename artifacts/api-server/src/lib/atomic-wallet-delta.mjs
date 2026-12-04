/**
 * Apply a wallet balance delta and its ledger entry atomically.
 * Debits only match when the current balance can cover the full amount.
 */
export async function applyAtomicWalletDelta(collection, customerId, balanceDelta, transaction) {
  if (!Number.isFinite(balanceDelta) || balanceDelta === 0) {
    throw new Error("Wallet balance delta must be a non-zero finite number");
  }

  const filter = { _id: customerId };
  if (balanceDelta < 0) {
    filter.walletBalance = { $gte: -balanceDelta };
  }

  const result = await collection.updateOne(
    filter,
    {
      $inc: { walletBalance: balanceDelta },
      $push: { walletTransactions: transaction },
    },
  );

  return result.matchedCount > 0;
}
