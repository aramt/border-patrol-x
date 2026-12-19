const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRateLimiter } = require("../src/rateLimit.js");

test("requests inside the window are allowed and then paused", () => {
  const limiter = createRateLimiter({
    maxPerWindow: 3,
    windowMs: 1000,
    minIntervalMs: 0,
    baseBackoffMs: 100,
    maxBackoffMs: 1000
  });
  for (let i = 0; i < 3; i++) {
    assert.equal(limiter.canRequest(i * 10).ok, true);
    limiter.recordSent(i * 10);
  }
  const blocked = limiter.canRequest(30);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "window");
  assert.equal(limiter.canRequest(1000).ok, true);
});

test("a minimum gap is enforced between lookups", () => {
  const limiter = createRateLimiter({
    maxPerWindow: 10,
    windowMs: 10_000,
    minIntervalMs: 500,
    baseBackoffMs: 1000,
    maxBackoffMs: 8000
  });
  assert.equal(limiter.canRequest(0).ok, true);
  limiter.recordSent(0);
  const tooSoon = limiter.canRequest(499);
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.reason, "interval");
  assert.equal(tooSoon.retryAfterMs, 1);
  assert.equal(limiter.canRequest(500).ok, true);
});

test("rate-limit responses back off exponentially and success resets the streak", () => {
  const limiter = createRateLimiter({
    maxPerWindow: 10,
    windowMs: 10_000,
    minIntervalMs: 0,
    baseBackoffMs: 100,
    maxBackoffMs: 350
  });
  const first = limiter.recordRateLimit(0);
  assert.equal(first.backoffMs, 100);
  assert.equal(limiter.canRequest(99).reason, "backoff");
  assert.equal(limiter.canRequest(100).ok, true);

  const second = limiter.recordRateLimit(100);
  assert.equal(second.backoffMs, 200);
  assert.equal(limiter.canRequest(299).ok, false);
  assert.equal(limiter.canRequest(300).ok, true);

  limiter.recordRateLimit(300);
  limiter.recordRateLimit(300);
  assert.equal(limiter.snapshot().backoffUntil, 300 + 350);
  assert.equal(limiter.canRequest(649).ok, false);
  assert.equal(limiter.canRequest(650).ok, true);

  limiter.recordSuccess();
  const afterReset = limiter.recordRateLimit(1000);
  assert.equal(afterReset.failures, 1);
  assert.equal(afterReset.backoffMs, 100);
});
