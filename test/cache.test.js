const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCache, usernameKey } = require("../src/cache.js");

test("username keys are case-insensitive and reject junk", () => {
  assert.equal(usernameKey("@Alice"), "alice");
  assert.equal(usernameKey("  bob_1 "), "bob_1");
  assert.equal(usernameKey("has space"), null);
  assert.equal(usernameKey("thisnameiswaytoolong"), null);
  assert.equal(usernameKey(""), null);
});

test("cache stores by username and expires on each status TTL", () => {
  const cache = createCache({ ttlMs: 1000, unknownTtlMs: 400, errorTtlMs: 100 });
  assert.equal(cache.set("Alice", { country: "Germany", status: "known" }, 0).country, "Germany");
  assert.equal(cache.get("@alice", 999).country, "Germany");
  assert.equal(cache.get("alice", 1000), null);

  cache.set("bob", { country: null, status: "unknown" }, 0);
  assert.equal(cache.get("bob", 399).status, "unknown");
  assert.equal(cache.get("bob", 399).country, null);
  assert.equal(cache.get("bob", 400), null);

  cache.set("cara", { status: "error", country: "France" }, 0);
  assert.equal(cache.get("cara", 50).status, "error");
  assert.equal(cache.get("cara", 50).country, null);
  assert.equal(cache.get("cara", 100), null);
});

test("a known country outlives an error for the same handle", () => {
  const cache = createCache({ ttlMs: 1000, errorTtlMs: 100 });
  cache.set("ada", { country: "Japan", status: "known", fetchedAt: 0 }, 0);
  const kept = cache.set("ada", { status: "error", fetchedAt: 500 }, 500);
  assert.equal(kept.status, "known");
  assert.equal(kept.country, "Japan");
  assert.equal(cache.get("ada", 999).country, "Japan");
  assert.equal(cache.get("ada", 1000), null);
});

test("bulk load drops expired rows and keeps fresh ones", () => {
  const cache = createCache({ ttlMs: 1000, unknownTtlMs: 1000, errorTtlMs: 1000 });
  cache.bulkLoad([
    { username: "fresh", country: "France", status: "known", fetchedAt: 900 },
    { username: "stale", country: "Spain", status: "known", fetchedAt: 0 },
    { username: "not a user", country: "Spain", status: "known", fetchedAt: 900 }
  ], 1000);
  assert.equal(cache.get("fresh", 1000).country, "France");
  assert.equal(cache.get("stale", 1000), null);
  assert.equal(cache.size(), 1);
});

test("the cache keeps only the newest entries once it is full", () => {
  const cache = createCache({ ttlMs: 10_000, maxEntries: 2 });
  cache.set("aaa", { country: "A", status: "known" }, 1);
  cache.set("bbb", { country: "B", status: "known" }, 2);
  cache.set("ccc", { country: "C", status: "known" }, 3);
  assert.equal(cache.get("aaa", 3), null);
  assert.equal(cache.get("bbb", 3).country, "B");
  assert.equal(cache.get("ccc", 3).country, "C");
  assert.deepEqual(cache.toJSON().map((entry) => entry.username), ["bbb", "ccc"]);
});

test("a later miss does not erase a known country", () => {
  const cache = createCache({ ttlMs: 10_000, unknownTtlMs: 10_000, errorTtlMs: 10_000 });
  cache.set("ada", { country: "Japan", status: "known", fetchedAt: 100 }, 100);
  assert.equal(cache.set("ada", { status: "unknown", fetchedAt: 200 }, 200).country, "Japan");
  assert.equal(cache.set("ada", { status: "error", fetchedAt: 300 }, 300).status, "known");
  assert.equal(cache.set("ada", { country: "Spain", status: "known", fetchedAt: 400 }, 400).country, "Spain");
});

test("an older lookup does not overwrite a newer country", () => {
  const cache = createCache({ ttlMs: 10_000 });
  cache.set("ada", { country: "Japan", status: "known", fetchedAt: 500 }, 500);
  const kept = cache.set("ada", { country: "Spain", status: "known", fetchedAt: 100 }, 500);
  assert.equal(kept.country, "Japan");
  assert.equal(cache.get("ada", 500).country, "Japan");
});

test("writing an expired entry does not revive it", () => {
  const cache = createCache({ ttlMs: 100 });
  assert.equal(cache.set("old", { country: "Italy", status: "known", fetchedAt: 0 }, 100), null);
  assert.equal(cache.get("old", 100), null);
});
