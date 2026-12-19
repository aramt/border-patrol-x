/*
 * Runs in the page's MAIN world so it can see the same fetch/XHR calls X makes
 * and reuse the logged-in session. It never reads timeline bodies. Country
 * data comes from AboutAccountQuery / user lookups, which are small.
 *
 * Anything thrown here is swallowed. A broken hook must not break x.com.
 */
(function () {
  "use strict";

  if (window.__xcfInjected) return;
  try { window.__xcfInjected = true; } catch (err) { return; }

  var ns = globalThis.XCF || {};
  var extractAccounts = ns.extractAccounts;
  var interpretAboutResponse = ns.interpretAboutResponse;
  var extractQueryId = ns.extractQueryId;
  var isQueryId = ns.isQueryId;
  var buildLookupPlan = ns.buildLookupPlan;
  var acceptChannelToken = ns.acceptChannelToken || function (cached, attribute, presented) {
    var expected = cached || attribute || "";
    if (!expected || presented == null || String(presented) !== String(expected)) return "";
    return String(expected);
  };
  var lookupShouldStop = ns.lookupShouldStop || function (kind) {
    return kind === "rateLimit" || kind === "auth";
  };
  try { delete globalThis.XCF; } catch (err) { /* the page may have frozen it */ }

  if (!extractAccounts || !interpretAboutResponse || !buildLookupPlan) {
    try { console.warn("[X Country Allowlist] page script is missing its helpers; lookups are off"); } catch (err) {}
    return;
  }

  // X's public web-client bearer. It identifies the web app, not the user.
  // Real requests prefer the Authorization header captured from X itself.
  var PUBLIC_BEARER = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

  var token = "";
  var pendingPosts = [];
  var pinned = null;
  var rejected = Object.create(null);
  var capturedAuth = "";
  var capturedExtra = null;
  var lookupQueue = [];
  var lookupRunning = false;

  function readToken() {
    try { return document.documentElement.getAttribute("data-xcf-channel") || ""; }
    catch (err) { return ""; }
  }

  function post(message) {
    try {
      var current = token || readToken();
      if (!current) {
        if (pendingPosts.length < 50) pendingPosts.push(message);
        return;
      }
      token = current;
      message.source = "xcf-page";
      message.token = token;
      window.postMessage(message, location.origin);
    } catch (err) { /* fail open */ }
  }

  function flushPending() {
    token = token || readToken();
    if (!token || !pendingPosts.length) return;
    var queued = pendingPosts.splice(0, pendingPosts.length);
    for (var i = 0; i < queued.length; i++) post(queued[i]);
  }

  var polls = 0;
  var pollTimer = setInterval(function () {
    polls += 1;
    flushPending();
    if (token || polls > 50) clearInterval(pollTimer);
  }, 20);

  function csrf() {
    try {
      var match = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
      return match ? decodeURIComponent(match[1]) : "";
    } catch (err) {
      return "";
    }
  }

  function shouldInspect(url) {
    if (!url) return false;
    var text = String(url);
    if (text.indexOf("graphql") === -1) return false;
    return /AboutAccountQuery|UserByScreenName|UserByRestId/i.test(text);
  }

  function headerValue(headers, name) {
    if (!headers) return "";
    var wanted = name.toLowerCase();
    try {
      if (typeof headers.get === "function") {
        return headers.get(name) || headers.get(wanted) || "";
      }
      if (Array.isArray(headers)) {
        for (var i = 0; i < headers.length; i++) {
          if (headers[i] && String(headers[i][0]).toLowerCase() === wanted) return headers[i][1] || "";
        }
        return "";
      }
      var keys = Object.keys(headers);
      for (var k = 0; k < keys.length; k++) {
        if (String(keys[k]).toLowerCase() === wanted) return headers[keys[k]] || "";
      }
    } catch (err) { /* ignore odd header bags */ }
    return "";
  }

  function captureAuth(source) {
    try {
      var headers = source && source.headers;
      var auth = headerValue(headers, "authorization");
      if (auth && String(auth).length < 500) capturedAuth = String(auth);
      if (!headers || !auth) return;
      var names = [
        "authorization",
        "x-twitter-auth-type",
        "x-twitter-active-user",
        "x-twitter-client-version",
        "x-client-uuid"
      ];
      var extra = {};
      for (var i = 0; i < names.length; i++) {
        var value = headerValue(headers, names[i]);
        if (value && String(value).length < 300) extra[names[i]] = String(value);
      }
      // x-client-transaction-id is bound to the URL it was minted for, so it
      // is not replayed. Reusing it makes a good query id look like a 404.
      if (extra.authorization) capturedExtra = extra;
    } catch (err) { /* ignore */ }
  }

  function hostFromUrl(url) {
    return String(url).indexOf("api.x.com") !== -1 ? "api" : "web";
  }

  function rememberQuery(id, host) {
    if (!isQueryId(id)) return;
    var useHost = host === "api" ? "api" : "web";
    if (rejected[id + "@" + useHost]) return;
    pinned = { id: id, host: useHost };
    post({ type: "query", query: pinned });
  }

  function inspectText(url, text) {
    try {
      if (typeof text !== "string" || !text || text.length > 1500000) return;
      var id = extractQueryId(url);
      if (id) rememberQuery(id, hostFromUrl(url));
      if (text.indexOf("account_based_in") === -1 && text.indexOf("accountBasedIn") === -1) return;
      var accounts = extractAccounts(text);
      if (accounts && accounts.length) post({ type: "accounts", accounts: accounts.slice(0, 20) });
    } catch (err) { /* fail open */ }
  }

  function hookFetch() {
    var orig = window.fetch;
    if (typeof orig !== "function" || orig.__xcf) return orig;
    function wrapped(input, init) {
      var url = "";
      try {
        url = typeof input === "string" ? input : (input && input.url) || "";
        captureAuth(init);
        if (input && typeof input === "object") captureAuth(input);
      } catch (err) { /* never block the page's own fetch */ }
      var result = orig.apply(this, arguments);
      try {
        if (shouldInspect(url) && result && typeof result.then === "function") {
          result.then(function (response) {
            try {
              if (!response || typeof response.clone !== "function") return;
              if (/AboutAccountQuery/.test(url) && response.headers) {
                var left = response.headers.get("x-rate-limit-remaining");
                var resetAt = response.headers.get("x-rate-limit-reset");
                if (left != null && resetAt != null) {
                  post({ type: "quota", quota: { remaining: Number(left), reset: Number(resetAt) * 1000 } });
                }
              }
              var copy = response.clone();
              copy.text().then(function (body) { inspectText(url, body); }).catch(function () {});
            } catch (err) { /* body was not cloneable */ }
          }).catch(function () {});
        }
      } catch (err) { /* fail open */ }
      return result;
    }
    try { wrapped.__xcf = true; } catch (err) { /* ignore */ }
    try { window.fetch = wrapped; } catch (err) { return orig; }
    return orig;
  }

  var origFetch = hookFetch();

  function hookXhr() {
    var proto = XMLHttpRequest && XMLHttpRequest.prototype;
    if (!proto || proto.__xcfOpen) return;
    var origOpen = proto.open;
    var origSend = proto.send;
    try {
      proto.open = function (method, url) {
        try { this.__xcfUrl = url; } catch (err) { /* ignore */ }
        return origOpen.apply(this, arguments);
      };
      proto.send = function () {
        try {
          var xhr = this;
          var url = xhr.__xcfUrl;
          if (shouldInspect(url)) {
            xhr.addEventListener("load", function () {
              try {
                var text = null;
                if (!xhr.responseType || xhr.responseType === "text") text = xhr.responseText;
                else if (xhr.responseType === "json" && xhr.response && typeof xhr.response === "object") {
                  text = JSON.stringify(xhr.response);
                }
                if (typeof text === "string") inspectText(url, text);
              } catch (err) { /* fail open */ }
            });
          }
        } catch (err) { /* fail open */ }
        return origSend.apply(this, arguments);
      };
      proto.__xcfOpen = true;
    } catch (err) { /* X may have sealed the prototype; active lookups still work */ }
  }

  try { hookXhr(); } catch (err) { /* fail open */ }

  function endpoint(id, username, host, extra) {
    var variables = { screenName: username };
    if (extra && extra.relay) {
      variables.__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider = true;
    }
    var query = "variables=" + encodeURIComponent(JSON.stringify(variables));
    if (extra && extra.features) query += "&features=" + encodeURIComponent("{}");
    if (host === "api") {
      return "https://api.x.com/graphql/" + id + "/AboutAccountQuery?" + query;
    }
    return location.origin + "/i/api/graphql/" + id + "/AboutAccountQuery?" + query;
  }

  function authHeaders() {
    var headers = {
      "content-type": "application/json",
      "x-twitter-active-user": "yes",
      "x-twitter-auth-type": "OAuth2Session",
      "x-twitter-client-language": "en",
      authorization: capturedAuth || ("Bearer " + PUBLIC_BEARER)
    };
    if (capturedExtra) {
      var keys = Object.keys(capturedExtra);
      for (var i = 0; i < keys.length; i++) headers[keys[i]] = capturedExtra[keys[i]];
    }
    headers["x-twitter-client-language"] = "en";
    headers.authorization = capturedAuth || headers.authorization || ("Bearer " + PUBLIC_BEARER);
    var csrfToken = csrf();
    if (csrfToken) headers["x-csrf-token"] = csrfToken;
    return headers;
  }

  function clientKind() {
    try {
      if (document.documentElement.getAttribute("data-app-version")) return "new";
    } catch (err) { /* classic fallback */ }
    return "classic";
  }

  function detailFor(result) {
    if (!result) return "";
    if (result.network) return "network";
    if (result.status) return "HTTP " + result.status;
    return "";
  }

  function classify(status, body) {
    if (status === 429) return "rateLimit";
    if (status === 401 || status === 403) return "auth";
    if (status === 404) return "bad-query";
    if (status >= 400) {
      var msg = "";
      try { msg = JSON.stringify(body && (body.errors || body) || "").slice(0, 500); }
      catch (err) { msg = ""; }
      if (/query.?id|not found|unknown operation|persistedquery/i.test(msg)) return "bad-query";
      return "error";
    }
    return "ok";
  }

  function observedQueries() {
    var found = [];
    try {
      var entries = performance.getEntriesByType("resource");
      for (var i = entries.length - 1; i >= 0 && found.length < 3; i--) {
        var id = extractQueryId(entries[i].name);
        if (id) found.push({ id: id, host: hostFromUrl(entries[i].name) });
      }
    } catch (err) { /* performance API can throw in odd frames */ }
    return found;
  }

  function discoverPinned() {
    var observed = observedQueries();
    if (observed.length) rememberQuery(observed[0].id, observed[0].host);
  }

  function needsExtraAttempt(text) {
    return /__relay_internal__|\bfeatures\b/i.test(String(text || "").slice(0, 800));
  }

  async function fetchAbout(username, candidate, extra) {
    try {
      var response = await origFetch(endpoint(candidate.id, username, candidate.host, extra), {
        method: "GET",
        credentials: "include",
        headers: authHeaders()
      });
      var text = "";
      try { text = await response.text(); } catch (err) { text = ""; }
      if (text.length > 1500000) text = "";
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (err) { body = null; }
      var quota = null;
      try {
        var remaining = response.headers.get("x-rate-limit-remaining");
        var resetAt = response.headers.get("x-rate-limit-reset");
        if (remaining != null && resetAt != null) {
          quota = { remaining: Number(remaining), reset: Number(resetAt) * 1000 };
        }
      } catch (err) { quota = null; }
      return {
        quota: quota,
        kind: classify(response.status, body || {}),
        status: response.status,
        body: body,
        text: text,
        network: false
      };
    } catch (err) {
      return { kind: "error", status: 0, body: null, text: "", network: true, quota: null };
    }
  }

  async function lookup(username, hinted) {
    if (!csrf()) {
      post({ type: "lookup-result", kind: "auth", username: username, detail: "missing ct0" });
      return;
    }
    var observed = observedQueries();
    var client = clientKind();
    var plan = buildLookupPlan({
      resolved: pinned,
      hinted: hinted,
      observed: observed,
      rejected: Object.keys(rejected),
      client: client
    });
    var expanded = !pinned;
    if (!plan.length) {
      post({ type: "lookup-result", kind: "bad-query", username: username, detail: "no query id" });
      return;
    }
    var last = null;
    var quota = null;
    var attempts = 0;
    var index = 0;
    while (index < plan.length && attempts < 8) {
      var candidate = plan[index];
      index += 1;
      attempts += 1;
      var result = await fetchAbout(username, candidate, null);
      var interpreted = result.kind === "ok" ? interpretAboutResponse(result.body, username) : null;
      if (!lookupShouldStop(result.kind) && !interpreted && needsExtraAttempt(result.text) && attempts < 8) {
        attempts += 1;
        result = await fetchAbout(username, candidate, { relay: true, features: true });
        interpreted = result.kind === "ok" ? interpretAboutResponse(result.body, username) : null;
      }
      last = result;
      if (result.quota) quota = result.quota;
      if (lookupShouldStop(result.kind)) {
        post({
          type: "lookup-result",
          kind: result.kind,
          username: username,
          detail: detailFor(result),
          quota: quota
        });
        return;
      }
      if (interpreted) {
        pinned = { id: candidate.id, host: candidate.host };
        post({
          type: "lookup-result",
          kind: "ok",
          username: interpreted.username || username,
          country: interpreted.country,
          query: pinned,
          quota: quota
        });
        return;
      }
      if (result.kind === "bad-query") rejected[candidate.key] = true;
      if (pinned && pinned.id === candidate.id) pinned = null;
      if (index >= plan.length && !expanded) {
        expanded = true;
        plan = buildLookupPlan({
          hinted: hinted,
          observed: observed,
          rejected: Object.keys(rejected),
          client: client
        });
        index = 0;
      }
    }
    var kind = last && last.kind === "bad-query" ? "bad-query" : "error";
    post({
      type: "lookup-result",
      kind: kind,
      username: username,
      detail: detailFor(last),
      quota: quota
    });
  }

  function pumpLookups() {
    if (lookupRunning) return;
    var next = lookupQueue.shift();
    if (!next) return;
    lookupRunning = true;
    lookup(next.username, next.query).then(function () {
      lookupRunning = false;
      pumpLookups();
    }).catch(function () {
      lookupRunning = false;
      post({ type: "lookup-result", kind: "error", username: next.username });
      pumpLookups();
    });
  }

  window.addEventListener("message", function (event) {
    try {
      if (event.source !== window || event.origin !== location.origin) return;
      var data = event.data;
      if (!data || data.source !== "xcf-ext" || !data.token) return;
      var current = acceptChannelToken(token, readToken(), data.token);
      if (!current) return;
      token = current;
      if (data.type === "config" && data.query && isQueryId(data.query.id)) {
        if (!rejected[data.query.id + "@" + (data.query.host === "api" ? "api" : "web")]) {
          pinned = { id: data.query.id, host: data.query.host === "api" ? "api" : "web" };
        }
      }
      if (data.type === "lookup" && typeof data.username === "string" && /^[A-Za-z0-9_]{1,15}$/.test(data.username)) {
        if (lookupQueue.length < 40) {
          lookupQueue.push({ username: data.username, query: data.query || pinned });
          pumpLookups();
        }
      }
    } catch (err) { /* fail open */ }
  });

  if (document.readyState === "complete") discoverPinned();
  else window.addEventListener("load", function () { try { discoverPinned(); } catch (err) {} });
})();
