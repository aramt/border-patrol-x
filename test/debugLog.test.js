const { test } = require("node:test");
const assert = require("node:assert/strict");
const { appendLookup, formatLookup } = require("../src/debugLog.js");

test("lookups are kept newest first and capped", () => {
  let log = [];
  log = appendLookup(log, { at: 1, username: "@Eigennvoid", country: "Poland", status: "ok" }, 2);
  log = appendLookup(log, { at: 2, username: "Other", country: null, status: "auth", detail: "missing ct0" }, 2);
  log = appendLookup(log, { at: 3, username: "Third", status: "bad-query", detail: "HTTP 404" }, 2);
  assert.equal(log.length, 2);
  assert.equal(log[0].username, "third");
  assert.equal(log[0].status, "bad-query");
  assert.equal(log[0].detail, "HTTP 404");
  assert.equal(log[1].username, "other");
  assert.equal(log[1].country, null);
});

test("an identical result refreshes the head instead of duplicating it", () => {
  const log = appendLookup(
    [{ at: 1, username: "eigennvoid", country: "Poland", status: "ok", detail: "" }],
    { at: 5, username: "Eigennvoid", country: "Poland", status: "ok" },
    20
  );
  assert.equal(log.length, 1);
  assert.equal(log[0].at, 5);
});

test("the popup line shows handle, country, and status", () => {
  assert.equal(
    formatLookup({ username: "eigennvoid", country: "Poland", status: "ok" }),
    "@eigennvoid — Poland — ok"
  );
  assert.equal(
    formatLookup({ username: "eigennvoid", status: "auth", detail: "missing ct0" }),
    "@eigennvoid — no country — auth (missing ct0)"
  );
});

test("junk entries and secrets in the detail are not stored raw beyond a short status", () => {
  const log = appendLookup([], {
    username: "bad handle!",
    country: "Poland",
    status: "ok"
  });
  assert.deepEqual(log, []);
  const kept = appendLookup([], {
    username: "eigennvoid",
    status: "weird",
    detail: "ct0=secret\nBearer abc"
  });
  assert.equal(kept[0].status, "error");
  assert.equal(kept[0].detail, "redacted");
});
