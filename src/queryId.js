(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // X rotates this persisted-query id. The list is a fallback for when the
  // page has not yet issued AboutAccountQuery itself. Newer ids are first.
  var KNOWN_ABOUT_QUERY_IDS = [
    "3M2SBIjPPDiTvMXkIWTx_w",
    "zs_jFPFT78rBpXv9Z3U2YQ",
    "XRqGa7EeokUU5kppkh13EA",
    "TzOG2twZEfhr9KmClvVVqA"
  ];

  function isQueryId(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]{10,80}$/.test(value);
  }

  function extractQueryId(url) {
    if (url == null) return null;
    var text = String(url);
    var match = text.match(/\/graphql\/([A-Za-z0-9_-]{10,80})\/AboutAccountQuery(?:[/?#]|$)/);
    if (match && isQueryId(match[1])) return match[1];
    return null;
  }

  function extractQueryIdFromSource(source) {
    if (!source || typeof source !== "string") return null;
    var patterns = [
      /queryId\s*:\s*["']([A-Za-z0-9_-]{10,80})["'][^"'{}]{0,80}operationName\s*:\s*["']AboutAccountQuery["']/,
      /operationName\s*:\s*["']AboutAccountQuery["'][^"'{}]{0,80}queryId\s*:\s*["']([A-Za-z0-9_-]{10,80})["']/,
      /["']([A-Za-z0-9_-]{10,80})\/AboutAccountQuery["']/,
      /\/graphql\/([A-Za-z0-9_-]{10,80})\/AboutAccountQuery/
    ];
    for (var i = 0; i < patterns.length; i++) {
      var match = source.match(patterns[i]);
      if (match && isQueryId(match[1])) return match[1];
    }
    return null;
  }

  // At most a handful of AboutAccountQuery calls. A resolved id is used
  // alone; otherwise observed ids lead and known ids are a short fallback.
  function buildLookupPlan(options) {
    var opts = options || {};
    var rejectedKeys = Object.create(null);
    (opts.rejected || []).forEach(function (key) {
      rejectedKeys[key] = true;
    });
    var plan = [];
    function add(id, host) {
      if (!isQueryId(id)) return;
      var useHost = host === "api" ? "api" : "web";
      var key = id + "@" + useHost;
      if (rejectedKeys[key]) return;
      for (var i = 0; i < plan.length; i++) {
        if (plan[i].key === key) return;
      }
      plan.push({ id: id, host: useHost, key: key });
    }

    var resolved = opts.resolved;
    if (resolved && isQueryId(resolved.id)) {
      add(resolved.id, resolved.host || "web");
      if (plan.length) return plan.slice(0, 1);
    }

    var hinted = opts.hinted;
    if (hinted && isQueryId(hinted.id)) add(hinted.id, hinted.host || "web");
    (opts.observed || []).forEach(function (item) {
      if (item) add(item.id, item.host || "web");
    });
    var ids = orderQueryIds(null, opts.known || KNOWN_ABOUT_QUERY_IDS, []);
    // The rebuilt x.com client calls api.x.com. The classic client calls
    // x.com/i/api. Try the host this page actually uses first, and keep the
    // other host in the plan so one HTTP error does not end the search.
    if (opts.client === "new" && ids[0]) add(ids[0], "api");
    ids.forEach(function (id) { add(id, "web"); });
    if (opts.client !== "new" && ids[0]) add(ids[0], "api");
    return plan.slice(0, 6);
  }

  // A rate limit or a logged-out session stops the plan. A wrong query id,
  // a generic HTTP error, or a network failure should try the next candidate.
  function lookupShouldStop(kind) {
    return kind === "rateLimit" || kind === "auth";
  }

  function orderQueryIds(preferred, known, rejected) {
    var reject = Object.create(null);
    (rejected || []).forEach(function (id) {
      if (isQueryId(id)) reject[id] = true;
    });
    var out = [];
    function push(id) {
      if (!isQueryId(id) || reject[id] || out.indexOf(id) !== -1) return;
      out.push(id);
    }
    if (Array.isArray(preferred)) preferred.forEach(push);
    else push(preferred);
    (known || KNOWN_ABOUT_QUERY_IDS).forEach(push);
    return out;
  }

  return {
    KNOWN_ABOUT_QUERY_IDS: KNOWN_ABOUT_QUERY_IDS.slice(),
    isQueryId: isQueryId,
    extractQueryId: extractQueryId,
    extractQueryIdFromSource: extractQueryIdFromSource,
    orderQueryIds: orderQueryIds,
    buildLookupPlan: buildLookupPlan,
    lookupShouldStop: lookupShouldStop
  };
});
