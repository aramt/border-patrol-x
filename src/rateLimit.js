(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function asNumber(value, fallback) {
    return typeof value === "number" && isFinite(value) && value >= 0 ? value : fallback;
  }

  function createRateLimiter(options) {
    var opts = options || {};
    var maxPerWindow = Math.max(1, asNumber(opts.maxPerWindow, 6));
    var windowMs = Math.max(1, asNumber(opts.windowMs, 60 * 1000));
    var minIntervalMs = asNumber(opts.minIntervalMs, 800);
    var baseBackoffMs = Math.max(1, asNumber(opts.baseBackoffMs, 20 * 1000));
    var maxBackoffMs = Math.max(baseBackoffMs, asNumber(opts.maxBackoffMs, 10 * 60 * 1000));
    // Requests left in X's own window that lookups must not use, so X's
    // About page (same endpoint, same quota) still loads.
    var reserve = asNumber(opts.reserve, 0);
    var stamps = [];
    var lastSentAt = null;
    var backoffUntil = 0;
    var failures = 0;

    function canRequest(now) {
      var time = Number(now);
      if (!isFinite(time)) return { ok: false, retryAfterMs: minIntervalMs || windowMs, reason: "backoff" };
      if (time < backoffUntil) {
        return { ok: false, retryAfterMs: backoffUntil - time, reason: "backoff" };
      }
      if (lastSentAt != null && time - lastSentAt < minIntervalMs) {
        return { ok: false, retryAfterMs: minIntervalMs - (time - lastSentAt), reason: "interval" };
      }
      stamps = stamps.filter(function (stamp) { return time - stamp < windowMs; });
      if (stamps.length >= maxPerWindow) {
        return { ok: false, retryAfterMs: Math.max(0, windowMs - (time - stamps[0])), reason: "window" };
      }
      return { ok: true, retryAfterMs: 0, reason: "ok" };
    }

    function recordSent(now) {
      var time = Number(now);
      if (!isFinite(time)) return;
      lastSentAt = time;
      stamps = stamps.filter(function (stamp) { return time - stamp < windowMs; });
      stamps.push(time);
    }

    function recordSuccess() {
      failures = 0;
    }

    function recordRateLimit(now) {
      var time = Number(now);
      if (!isFinite(time)) time = 0;
      failures += 1;
      var delay = Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, failures - 1));
      backoffUntil = Math.max(backoffUntil, time + delay);
      return { backoffMs: delay, backoffUntil: backoffUntil, failures: failures };
    }

    // X reports its quota on every response (x-rate-limit-remaining and
    // x-rate-limit-reset). When only the reserve is left, or X says 429,
    // pause until X's window resets.
    function recordQuota(remaining, resetAtMs, now) {
      var left = Number(remaining);
      var resetAt = Number(resetAtMs);
      var time = Number(now);
      if (!isFinite(left) || !isFinite(resetAt) || !isFinite(time) || resetAt <= time) return false;
      if (left > reserve) return false;
      backoffUntil = Math.max(backoffUntil, Math.min(resetAt, time + 20 * 60 * 1000));
      return true;
    }

    function reset() {
      stamps = [];
      lastSentAt = null;
      backoffUntil = 0;
      failures = 0;
    }

    function snapshot() {
      return {
        failures: failures,
        backoffUntil: backoffUntil,
        inWindow: stamps.length,
        lastSentAt: lastSentAt
      };
    }

    return {
      canRequest: canRequest,
      recordSent: recordSent,
      recordSuccess: recordSuccess,
      recordRateLimit: recordRateLimit,
      recordQuota: recordQuota,
      reset: reset,
      snapshot: snapshot
    };
  }

  return { createRateLimiter: createRateLimiter };
});
