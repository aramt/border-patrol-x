(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var USERNAME = /^[A-Za-z0-9_]{1,15}$/;
  var DAY = 24 * 60 * 60 * 1000;

  function asNumber(value, fallback) {
    return typeof value === "number" && isFinite(value) && value >= 0 ? value : fallback;
  }

  function usernameKey(username) {
    if (typeof username !== "string") return null;
    var trimmed = username.trim().replace(/^@+/, "");
    if (!USERNAME.test(trimmed)) return null;
    return trimmed.toLowerCase();
  }

  function cloneEntry(entry) {
    return {
      username: entry.username,
      country: entry.country,
      status: entry.status,
      fetchedAt: entry.fetchedAt
    };
  }

  function createCache(options) {
    var opts = options || {};
    var ttlMs = asNumber(opts.ttlMs, DAY);
    var unknownTtlMs = asNumber(opts.unknownTtlMs, 6 * 60 * 60 * 1000);
    var errorTtlMs = asNumber(opts.errorTtlMs, 15 * 60 * 1000);
    var maxEntries = Math.max(1, asNumber(opts.maxEntries, 5000));
    var nowFn = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var entries = new Map();

    function ttlFor(status) {
      if (status === "error") return errorTtlMs;
      if (status === "unknown") return unknownTtlMs;
      return ttlMs;
    }

    function expired(entry, time) {
      return time - entry.fetchedAt >= ttlFor(entry.status);
    }

    function get(username, now) {
      var key = usernameKey(username);
      if (!key) return null;
      var time = now == null ? nowFn() : now;
      var entry = entries.get(key);
      if (!entry) return null;
      if (expired(entry, time)) {
        entries.delete(key);
        return null;
      }
      return cloneEntry(entry);
    }

    function set(username, record, now) {
      var key = usernameKey(username);
      if (!key || !record || typeof record !== "object") return null;
      var time = now == null ? nowFn() : now;
      var fetchedAt = asNumber(record.fetchedAt, time);
      var status = record.status;
      if (status !== "known" && status !== "unknown" && status !== "error") {
        status = record.country ? "known" : "unknown";
      }
      var country = null;
      if (status === "known") {
        country = typeof record.country === "string" ? record.country.trim() : "";
        if (!country) status = "unknown";
      }
      var entry = {
        username: key,
        country: status === "known" ? country : null,
        status: status,
        fetchedAt: fetchedAt
      };
      var existing = entries.get(key);
      if (existing && !expired(existing, time)) {
        if (existing.fetchedAt > fetchedAt) return cloneEntry(existing);
        // A later miss or transport error must not erase a country X already gave us.
        if (existing.status === "known" && entry.status !== "known") return cloneEntry(existing);
        if (existing.status === "unknown" && entry.status === "error") return cloneEntry(existing);
      }
      if (expired(entry, time)) {
        entries.delete(key);
        return null;
      }
      entries.delete(key);
      entries.set(key, entry);
      while (entries.size > maxEntries) {
        var oldest = entries.keys().next().value;
        entries.delete(oldest);
      }
      return cloneEntry(entry);
    }

    function prune(now) {
      var time = now == null ? nowFn() : now;
      entries.forEach(function (entry, key) {
        if (expired(entry, time)) entries.delete(key);
      });
      while (entries.size > maxEntries) {
        entries.delete(entries.keys().next().value);
      }
      return entries.size;
    }

    function bulkLoad(list, now) {
      if (!Array.isArray(list)) return 0;
      var time = now == null ? nowFn() : now;
      list.forEach(function (item) {
        if (!item) return;
        set(item.username, item, time);
      });
      return entries.size;
    }

    function toJSON() {
      return Array.from(entries.values()).map(cloneEntry);
    }

    return {
      get: get,
      set: set,
      prune: prune,
      bulkLoad: bulkLoad,
      toJSON: toJSON,
      size: function () { return entries.size; }
    };
  }

  return {
    createCache: createCache,
    usernameKey: usernameKey
  };
});
