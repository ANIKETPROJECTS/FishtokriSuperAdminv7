import assert from "node:assert/strict";
import test from "node:test";
import { parseListResponse } from "../src/lib/parse-list-response.mjs";

test("accepts a bare list", () => {
  const contacts = [{ number: "123" }];
  assert.equal(parseListResponse(contacts, "contacts"), contacts);
});

test("unwraps a resource-specific list envelope", () => {
  const contacts = [{ number: "123" }];
  assert.equal(
    parseListResponse({ contacts }, "contacts", ["contacts"]),
    contacts,
  );
});

test("unwraps nested common response envelopes", () => {
  const messages = [{ id: "message-1" }];
  assert.equal(
    parseListResponse({ data: { messages } }, "messages", ["messages"]),
    messages,
  );
});

test("rejects an object without a recognized list instead of crashing later", () => {
  assert.throws(
    () => parseListResponse({ error: "Unauthorized" }, "contacts", ["contacts"]),
    /WhatsApp contacts response did not contain a list/,
  );
});
