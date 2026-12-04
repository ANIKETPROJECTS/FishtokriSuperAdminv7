import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFailedFtwPaymentFilter,
  buildFailedFtwPaymentExpiryBackfillFilter,
  buildFailedFtwPaymentExpiryExtensionFilter,
  buildFailedFtwPaymentExpiryPipeline,
  buildExpiredFtwPaymentFilter,
  buildFtwPaymentExpiryBackfillFilter,
  buildFtwPaymentExpiryExtensionFilter,
  buildFtwPaymentExpiryPipeline,
  canAcceptFtwSettlement,
  FTW_FAILED_FILTER,
  FTW_FAILED_PAYMENT_GRACE_MINUTES,
  FTW_PAYMENT_TIMEOUT_MINUTES,
  FTW_PENDING_FILTER,
} from "../src/services/ftw-order-lifecycle-policy.mjs";

const createdAt = new Date("2026-10-28T09:02:24.490Z");
const expiresAt = new Date(createdAt.getTime() + 10 * 60 * 1000);

test("FTW payment window is ten minutes from order creation", () => {
  assert.equal(FTW_PAYMENT_TIMEOUT_MINUTES, 10);
  assert.equal(expiresAt.toISOString(), "2026-10-28T09:12:24.490Z");
});

test("pending FTW payment accepts settlement only within the payment window", () => {
  const order = {
    orderId: "#FTW2026102837",
    paymentStatus: "pending",
    paymentExpiresAt: expiresAt,
  };

  assert.equal(
    canAcceptFtwSettlement(order, "completed", new Date("2026-10-28T09:04:42.343Z").getTime()),
    true,
  );
  assert.equal(
    canAcceptFtwSettlement(order, "completed", expiresAt.getTime()),
    false,
  );
});

test("failed FTW payment cannot be revived by a later successful settlement", () => {
  const failedOrder = {
    orderId: "#FTW2026102837",
    paymentStatus: "failed",
    paymentExpiresAt: expiresAt,
  };

  assert.equal(
    canAcceptFtwSettlement(failedOrder, "completed", new Date("2026-10-28T09:04:42.343Z").getTime()),
    false,
  );
});

test("failed FTW payments wait two minutes from when failure is observed", () => {
  const filter = buildFailedFtwPaymentFilter();
  assert.deepEqual(filter.paymentStatus, FTW_FAILED_FILTER);
  assert.deepEqual(filter.isDeleted, { $ne: true });
  assert.deepEqual(filter.paymentExpiresAt, { $type: "date" });
  assert.deepEqual(filter.$expr, { $lte: ["$paymentExpiresAt", "$$NOW"] });
  assert.equal(FTW_FAILED_PAYMENT_GRACE_MINUTES, 2);
});

test("pending-payment cleanup remains gated by the ten-minute expiry", () => {
  const pendingFilter = buildExpiredFtwPaymentFilter(FTW_PENDING_FILTER);

  assert.deepEqual(pendingFilter.paymentExpiresAt, { $type: "date" });
  assert.deepEqual(pendingFilter.$expr, { $lte: ["$paymentExpiresAt", "$$NOW"] });
  assert.deepEqual(pendingFilter.isDeleted, { $ne: true });
  assert.deepEqual(pendingFilter.paymentStatus, FTW_PENDING_FILTER);
});

test("pending payment expiry is backfilled independently", () => {
  const filter = buildFtwPaymentExpiryBackfillFilter();
  assert.deepEqual(filter.paymentStatus, FTW_PENDING_FILTER);
});

test("failed orders without an observed timestamp receive a two-minute expiry", () => {
  const filter = buildFailedFtwPaymentExpiryBackfillFilter();
  assert.deepEqual(filter.paymentStatus, FTW_FAILED_FILTER);
  assert.deepEqual(filter.$or, [
    { paymentFailureObservedAt: { $exists: false } },
    { paymentFailureObservedAt: null },
    { paymentExpiresAt: { $exists: false } },
    { paymentExpiresAt: null },
  ]);
  assert.equal(
    buildFailedFtwPaymentExpiryPipeline()[0].$set.paymentExpiresAt.$dateAdd.amount,
    2,
  );
});

test("pending orders with the former seven-minute expiry are extended to ten minutes", () => {
  const filter = buildFtwPaymentExpiryExtensionFilter();
  assert.deepEqual(filter.paymentStatus, FTW_PENDING_FILTER);
  assert.deepEqual(filter.createdAt, { $type: "date" });
  assert.equal(
    buildFtwPaymentExpiryPipeline()[0].$set.paymentExpiresAt.$dateAdd.amount,
    10,
  );
});

test("failed expiry is corrected from the observed failure time", () => {
  const filter = buildFailedFtwPaymentExpiryExtensionFilter();
  assert.deepEqual(filter.paymentStatus, FTW_FAILED_FILTER);
  assert.deepEqual(filter.paymentFailureObservedAt, { $type: "date" });
  assert.deepEqual(
    filter.$expr.$ne[1].$dateAdd,
    {
      startDate: "$paymentFailureObservedAt",
      unit: "minute",
      amount: 2,
    },
  );
});
