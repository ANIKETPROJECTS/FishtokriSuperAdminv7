import test from "node:test";
import assert from "node:assert/strict";
import { customerHealthCsv } from "../src/components/analytics/customer-health-csv.mjs";

test("exports customer details with CSV escaping and formula protection", () => {
  const csv = customerHealthCsv([{
    name: '=HYPERLINK("https://example.com")',
    phone: "0987654321",
    orders: 3,
    spend: 1200,
    firstOrder: "2026-01-01T00:00:00Z",
    lastOrder: "2026-01-31T00:00:00Z",
    daysSinceLast: 10,
  }], "At risk");
  assert.match(csv, /"Segment","Name","Phone","Orders"/);
  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.com"")"`));
  assert.ok(csv.includes('"0987654321","3","1200"'));
  assert.equal(csv.split("\r\n").length, 2);
});

test("exports only the rows supplied to it", () => {
  assert.equal(customerHealthCsv([], "New").split("\r\n").length, 1);
});
