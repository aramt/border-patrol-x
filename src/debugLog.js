(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STATUSES = {
    ok: true,
    unknown: true,
    pending: true,
    auth: true,
    "rate-limit": true,
    "bad-query": true,
    error: true
  };

  function cleanDetail(detail) {
    if (typeof detail !== "string") return "";
    var text = detail.replace(/\s+/g, " ").trim().slice(0, 80);
    if (/bearer|ct0=|authorization|cookie|token/i.test(text)) return "redacted";
    if (!/^[A-Za-z0-9 .:_-]{0,80}$/.test(text)) return "";
    return text;
  }

  function cleanEntry(entry) {
    if (!entry || typeof entry !== "object") return null;
    var username = typeof entry.username === "string"
      ? entry.username.trim().replace(/^@+/, "").toLowerCase()
      : "";
    if (!/^[a-z0-9_]{1,15}$/.test(username)) return null;
    var status = STATUSES[entry.status] ? entry.status : "error";
    var country = null;
    if (typeof entry.country === "string" && entry.country.trim()) {
      country = entry.country.trim().slice(0, 80);
    }
    var detail = cleanDetail(entry.detail);
    var at = typeof entry.at === "number" && isFinite(entry.at) ? entry.at : 0;
    return {
      at: at,
      username: username,
      country: country,
      status: status,
      detail: detail
    };
  }

  // Newest first. A repeat of the same result refreshes the head instead of
  // filling the list with identical rows while a timeline scrolls.
  function appendLookup(log, entry, limit) {
    var cap = typeof limit === "number" && limit > 0 ? Math.min(Math.floor(limit), 50) : 20;
    var next = [];
    if (Array.isArray(log)) {
      for (var i = 0; i < log.length; i++) {
        var existing = cleanEntry(log[i]);
        if (existing) next.push(existing);
      }
    }
    var cleaned = entry ? cleanEntry(entry) : null;
    if (cleaned) {
      var head = next[0];
      if (
        head &&
        head.username === cleaned.username &&
        head.status === cleaned.status &&
        head.country === cleaned.country &&
        head.detail === cleaned.detail
      ) {
        next[0] = cleaned;
      } else {
        next.unshift(cleaned);
      }
    }
    return next.slice(0, cap);
  }

  function formatLookup(entry) {
    var row = cleanEntry(entry);
    if (!row) return "";
    var country = row.country || "no country";
    var extra = row.detail ? " (" + row.detail + ")" : "";
    return "@" + row.username + " — " + country + " — " + row.status + extra;
  }

  return {
    appendLookup: appendLookup,
    formatLookup: formatLookup
  };
});
