/*
 * Isolated-world half of the filter. Watches the timeline, asks the MAIN-world
 * hook to look up unknown authors, and hides or collapses posts. Every entry
 * point fails open: on any error the post stays visible and x.com keeps working.
 */
(function () {
  "use strict";

  var XCF = globalThis.XCF;
  if (!XCF || !XCF.decide || !XCF.createCache || !XCF.sanitizeSettings || !XCF.usernameFromUrl || !XCF.pickAuthor) return;

  // src/queryId.js is loaded only in the MAIN world: Chrome injects a file
  // listed in two content-script entries only once per frame, so sharing it
  // left inject.js without buildLookupPlan. This copy of the check is enough here.
  function isQueryId(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]{10,80}$/.test(value);
  }

  var CACHE_OPTIONS = {
    // An account's "based in" rarely changes, and every lookup spends X's
    // 50-per-15-minute quota, so results are kept for a long time.
    ttlMs: 30 * 24 * 60 * 60 * 1000,
    unknownTtlMs: 7 * 24 * 60 * 60 * 1000,
    errorTtlMs: 20 * 1000,
    maxEntries: 5000
  };

  var token = "";
  try {
    token = (globalThis.crypto && typeof crypto.randomUUID === "function")
      ? crypto.randomUUID()
      : String(Math.random()).slice(2) + String(Date.now());
  } catch (err) {
    token = String(Math.random()).slice(2) + String(Date.now());
  }
  try { document.documentElement.setAttribute("data-xcf-channel", token); }
  catch (err) { return; }

  var settings = XCF.sanitizeSettings(null);
  var cache = XCF.createCache(CACHE_OPTIONS);
  // X allows 50 AboutAccountQuery calls per 15 minutes, shared with X's own
  // About page. The window below is a fallback; recordQuota follows the
  // headers X sends and keeps 10 calls for the user.
  var limiter = XCF.createRateLimiter({
    maxPerWindow: 40,
    windowMs: 15 * 60 * 1000,
    reserve: 10,
    minIntervalMs: 250,
    baseBackoffMs: 20 * 1000,
    maxBackoffMs: 10 * 60 * 1000
  });
  var seen = [];
  var query = null;
  var queue = [];
  var queued = Object.create(null);
  var inflight = "";
  var inflightTimer = null;
  var pumpTimer = null;
  var persistTimer = null;
  var writingCache = false;
  var scanScheduled = false;
  var lastCount = -1;
  var log = [];
  var POST_SELECTOR = 'article, [data-testid="notification"], [data-href*="/status/"]';

  function postToPage(message) {
    try {
      message.source = "xcf-ext";
      message.token = token;
      window.postMessage(message, location.origin);
    } catch (err) { /* fail open */ }
  }

  function safeSend(message, callback) {
    try {
      chrome.runtime.sendMessage(message, function (response) {
        var error = chrome.runtime.lastError;
        if (callback) callback(error ? null : response);
      });
    } catch (err) {
      if (callback) callback(null);
    }
  }

  function loadState() {
    safeSend({ type: "getState" }, function (response) {
      try {
        if (response && response.ok) {
          settings = XCF.sanitizeSettings(response.settings);
          if (
            response.settings &&
            typeof response.settings === "object" &&
            (response.settings.enabled !== settings.enabled ||
              response.settings.userDisabled !== settings.userDisabled)
          ) {
            safeSend({ type: "setSettings", settings: settings });
          }
          cache.bulkLoad(response.cache || [], Date.now());
          seen = Array.isArray(response.seen) ? response.seen.slice() : [];
          if (XCF.appendLookup) log = XCF.appendLookup(response.log || [], null, 20);
          applyPause(response.pause);
          if (response.query && isQueryId(response.query.id)) {
            query = {
              id: response.query.id,
              host: response.query.host === "api" ? "api" : "web"
            };
          }
        }
      } catch (err) { /* keep defaults, which leave filtering off */ }
      postToPage({ type: "config", query: query });
      scheduleScan();
      pump();
    });
  }

  function noteSeen(country) {
    try {
      var canonical = XCF.canonicalize(country);
      if (!canonical || !canonical.label || canonical.known) return;
      if (seen.indexOf(canonical.label) !== -1) return;
      seen.push(canonical.label);
      if (seen.length > 100) seen = seen.slice(-100);
      safeSend({ type: "setSeen", seen: seen });
    } catch (err) { /* the allowlist still works without seen labels */ }
  }

  function rememberQuery(next) {
    try {
      if (!next || !isQueryId(next.id)) return;
      var host = next.host === "api" ? "api" : "web";
      if (query && query.id === next.id && query.host === host) return;
      query = { id: next.id, host: host };
      safeSend({ type: "setQuery", query: query });
      postToPage({ type: "config", query: query });
    } catch (err) { /* lookups can continue with the in-memory id */ }
  }

  var sharedPause = 0;

  // Tell every x.com tab, and the next page load, to wait as long as this one.
  function sharePause() {
    try {
      var until = limiter.snapshot().backoffUntil;
      if (!until || until <= Date.now() || until <= sharedPause) return;
      sharedPause = until;
      safeSend({ type: "setPause", until: until });
    } catch (err) { /* this tab still waits on its own */ }
  }

  function applyPause(until) {
    var value = Number(until);
    if (!isFinite(value) || value <= Date.now()) return;
    sharedPause = Math.max(sharedPause, value);
    limiter.recordQuota(0, value, Date.now());
  }

  function applyQuota(quota) {
    if (!quota) return;
    if (limiter.recordQuota(quota.remaining, quota.reset, Date.now())) sharePause();
  }

  function schedulePersist() {
    if (persistTimer) return;
    persistTimer = setTimeout(function () {
      persistTimer = null;
      try {
        writingCache = true;
        safeSend({ type: "setCache", cache: cache.toJSON() }, function () {
          setTimeout(function () { writingCache = false; }, 400);
        });
      } catch (err) {
        writingCache = false;
      }
    }, 800);
  }

  function storeAccount(username, country) {
    var status = country ? "known" : "unknown";
    var stored = cache.set(username, { country: country || null, status: status }, Date.now());
    if (country) noteSeen(country);
    schedulePersist();
    return stored;
  }

  function finishInflight() {
    if (inflightTimer) {
      clearTimeout(inflightTimer);
      inflightTimer = null;
    }
    inflight = "";
    scheduleScan();
    pump();
  }

  function recordLookup(entry) {
    try {
      if (!XCF.appendLookup) return;
      log = XCF.appendLookup(log, entry, 20);
      safeSend({ type: "setLog", log: log });
    } catch (err) { /* the filter still runs without the debug view */ }
  }

  function statusForLookup(data) {
    if (!data) return "error";
    if (data.kind === "ok") return data.country ? "ok" : "unknown";
    if (data.kind === "rateLimit") return "rate-limit";
    if (data.kind === "auth") return "auth";
    if (data.kind === "bad-query") return "bad-query";
    return "error";
  }

  function onLookup(data) {
    var key = data && data.username ? String(data.username).toLowerCase() : "";
    var mine = !!(inflight && key && inflight === key);
    try {
      if (!data) return;
      recordLookup({
        at: Date.now(),
        username: data.username,
        country: data.kind === "ok" ? (data.country || null) : null,
        status: statusForLookup(data),
        detail: data.detail || ""
      });
      applyQuota(data.quota);
      if (data.kind === "ok") {
        limiter.recordSuccess();
        if (data.query) rememberQuery(data.query);
        storeAccount(data.username, data.country || null);
      } else if (data.kind === "rateLimit" || data.kind === "auth") {
        limiter.recordRateLimit(Date.now());
        if (data.kind === "rateLimit") sharePause();
        if (key) cache.set(key, { status: "error" }, Date.now());
        schedulePersist();
      } else if (data.kind === "bad-query") {
        query = null;
        safeSend({ type: "setQuery", query: null });
        if (key) cache.set(key, { status: "error" }, Date.now());
        schedulePersist();
      } else if (key) {
        cache.set(key, { status: "error" }, Date.now());
        schedulePersist();
      }
    } catch (err) { /* fail open */ }
    if (mine) finishInflight();
    else scheduleScan();
  }

  function absorbAccounts(accounts) {
    if (!Array.isArray(accounts)) return;
    var touchedInflight = false;
    for (var i = 0; i < accounts.length && i < 20; i++) {
      var account = accounts[i];
      if (!account || !account.username) continue;
      try {
        storeAccount(account.username, account.country || null);
        recordLookup({
          at: Date.now(),
          username: account.username,
          country: account.country || null,
          status: account.country ? "ok" : "unknown",
          detail: "seen on X"
        });
        if (inflight && account.username.toLowerCase() === inflight) touchedInflight = true;
      } catch (err) { /* keep going */ }
    }
    if (touchedInflight) finishInflight();
    else scheduleScan();
  }

  window.addEventListener("message", function (event) {
    try {
      if (event.source !== window || event.origin !== location.origin) return;
      var data = event.data;
      if (!data || data.source !== "xcf-page" || data.token !== token) return;
      try { document.documentElement.removeAttribute("data-xcf-channel"); }
      catch (err) { /* the token is already cached */ }
      if (data.type === "accounts") absorbAccounts(data.accounts);
      else if (data.type === "lookup-result") onLookup(data);
      else if (data.type === "query") rememberQuery(data.query);
      else if (data.type === "quota") { applyQuota(data.quota); pump(); }
    } catch (err) { /* fail open */ }
  });

  function isNestedArticle(node) {
    if (!node || !node.parentElement || !node.parentElement.closest) return false;
    if (node.tagName === "ARTICLE") return !!node.parentElement.closest("article");
    if (node.getAttribute && node.getAttribute("data-testid") === "notification") {
      return !!node.closest("article");
    }
    return false;
  }

  function insideChildArticle(node, post) {
    if (!node || !node.closest) return false;
    var article = node.closest("article");
    if (!article || article === post) return false;
    return !!(post.contains && post.contains(article));
  }

  function isInPostText(node, post) {
    if (!node || !node.closest) return false;
    var text = node.closest('[data-testid="tweetText"]');
    if (text && post.contains && post.contains(text)) return true;
    var body = node.closest('[dir="auto"]');
    if (!body || (post.contains && !post.contains(body))) return false;
    var className = typeof body.className === "string" ? body.className : "";
    return className.indexOf("whitespace-pre-wrap") !== -1;
  }

  function authorOf(post) {
    try {
      var candidates = [];
      function add(username, source, node, inText) {
        if (!username) return;
        candidates.push({
          username: username,
          source: source,
          inQuote: insideChildArticle(node, post),
          inText: !!inText
        });
      }
      var avatars = post.querySelectorAll('[data-post-avatar="true"] img[alt], [data-post-avatar="true"] a[href]');
      for (var a = 0; a < avatars.length; a++) {
        var avatar = avatars[a];
        if (avatar.tagName === "IMG") add(XCF.usernameFromAlt(avatar.getAttribute("alt")), "avatar", avatar, false);
        else add(XCF.usernameFromUrl(avatar.getAttribute("href"), location.href), "avatar", avatar, false);
      }
      var blocks = post.querySelectorAll('[data-testid="User-Name"], [data-testid="User-Names"]');
      for (var i = 0; i < blocks.length; i++) {
        var links = blocks[i].querySelectorAll("a[href]");
        for (var j = 0; j < links.length; j++) {
          add(XCF.usernameFromUrl(links[j].getAttribute("href"), location.href), "header", links[j], false);
        }
      }
      var statusHref = post.getAttribute && post.getAttribute("data-href");
      if (!statusHref && post.closest) {
        var statusNode = post.closest('[data-href*="/status/"]');
        if (statusNode) statusHref = statusNode.getAttribute("data-href");
      }
      add(XCF.usernameFromUrl(statusHref, location.href), "status", post, false);
      var all = post.querySelectorAll("a[href]");
      for (var k = 0; k < all.length; k++) {
        var href = all[k].getAttribute("href");
        var source = /\/status\/\d/.test(String(href)) ? "status" : "link";
        add(XCF.usernameFromUrl(href, location.href), source, all[k], isInPostText(all[k], post));
      }
      return XCF.pickAuthor(candidates);
    } catch (err) { /* fail open: no author means the post stays */ }
    return null;
  }

  function markTarget(post) {
    try {
      var cell = post.closest && post.closest('[data-testid="cellInnerDiv"]');
      if (!cell) return post;
      var top = 0;
      var articles = cell.querySelectorAll("article");
      for (var i = 0; i < articles.length; i++) {
        if (!isNestedArticle(articles[i])) top += 1;
      }
      var notifications = cell.querySelectorAll('[data-testid="notification"]');
      var looseNotes = 0;
      for (var n = 0; n < notifications.length; n++) {
        if (!notifications[n].closest("article")) looseNotes += 1;
      }
      if (top + looseNotes === 1) return cell;
    } catch (err) { /* mark the post itself */ }
    return post;
  }

  function clearMarks(el) {
    if (!el || !el.removeAttribute) return;
    el.removeAttribute("data-xcf-hidden");
    el.removeAttribute("data-xcf-removed");
    el.removeAttribute("data-xcf-collapsed");
    el.removeAttribute("data-xcf-label");
  }

  function clearAllMarks() {
    try {
      var marked = document.querySelectorAll("[data-xcf-sig]");
      for (var i = 0; i < marked.length; i++) {
        clearMarks(marked[i]);
        marked[i].removeAttribute("data-xcf-sig");
        marked[i].removeAttribute("data-xcf-user");
      }
    } catch (err) { /* ignore */ }
  }

  function wasRevealed(el, handle) {
    try {
      return !!(el && el.getAttribute && handle &&
        el.getAttribute("data-xcf-revealed") === String(handle).toLowerCase());
    } catch (err) {
      return false;
    }
  }

  function enqueue(handle, element) {
    var key = String(handle || "").toLowerCase();
    if (!key || queued[key] || inflight === key) return;
    var inView = false;
    try {
      var rect = element.getBoundingClientRect();
      inView = rect.bottom > 0 && rect.top < (window.innerHeight || 0);
    } catch (err) { inView = false; }
    if (!inView && queue.length >= 80) return;
    queued[key] = true;
    if (inView) queue.unshift(key);
    else queue.push(key);
    pump();
  }

  function maybeEnqueue(handle, entry, element) {
    if (!settings.enabled || !handle) return;
    if (entry) return;
    enqueue(handle, element);
  }

  function applyPost(post) {
    var handle = authorOf(post);
    var target = markTarget(post);
    if (!handle) {
      if (target && target.removeAttribute) {
        clearMarks(target);
        target.removeAttribute("data-xcf-sig");
        target.removeAttribute("data-xcf-user");
      }
      return;
    }
    var entry = null;
    try { entry = cache.get(handle, Date.now()); }
    catch (err) { entry = null; }
    var decision;
    try {
      decision = XCF.decide({
        enabled: settings.enabled,
        presentation: settings.presentation,
        unknownCountry: settings.unknownCountry,
        allowlist: settings.allowlist,
        country: entry ? entry.country : null,
        status: entry ? entry.status : "pending"
      });
    } catch (err) {
      decision = { action: "show", label: null };
    }
    var showIt = !settings.enabled || decision.action === "show" || wasRevealed(target, handle);
    if (!wasRevealed(target, handle) && target.removeAttribute) {
      target.removeAttribute("data-xcf-revealed");
    }
    var sig = handle.toLowerCase() + "|" + (showIt ? "show" : decision.action) + "|" + (decision.label || "");
    if (target.getAttribute && target.getAttribute("data-xcf-sig") === sig) {
      maybeEnqueue(handle, entry, target);
      return;
    }
    clearMarks(target);
    target.setAttribute("data-xcf-sig", sig);
    target.setAttribute("data-xcf-user", handle);
    if (!showIt) {
      target.setAttribute("data-xcf-hidden", "1");
      target.setAttribute("data-xcf-label", decision.label || XCF.placeholderLabel(decision.countryLabel));
      if (decision.action === "hide") target.setAttribute("data-xcf-removed", "1");
      else target.setAttribute("data-xcf-collapsed", "1");
    }
    maybeEnqueue(handle, entry, target);
  }

  function isPostRoot(node) {
    if (!node || !node.matches || isNestedArticle(node)) return false;
    if (node.matches("article") || (node.getAttribute && node.getAttribute("data-testid") === "notification")) {
      return true;
    }
    var href = node.getAttribute && node.getAttribute("data-href");
    if (href && String(href).indexOf("/status/") !== -1) {
      if (node.closest && node.closest("article")) return false;
      if (node.querySelector && node.querySelector("article")) return false;
      return true;
    }
    return false;
  }

  function eachPost(scope, visit) {
    if (!scope || !scope.querySelectorAll) return;
    if (isPostRoot(scope)) visit(scope);
    var nodes = scope.querySelectorAll(POST_SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      if (isPostRoot(nodes[i])) visit(nodes[i]);
    }
  }

  function scan(root) {
    try {
      eachPost(root || document, function (post) {
        try { applyPost(post); }
        catch (err) { /* leave this post alone */ }
      });
      reportCount();
    } catch (err) { /* fail open */ }
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    var schedule = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    schedule(function () {
      scanScheduled = false;
      scan(document);
    });
  }

  function reportCount() {
    try {
      var count = document.querySelectorAll("[data-xcf-hidden='1']").length;
      if (count === lastCount) return;
      lastCount = count;
      safeSend({ type: "hiddenCount", count: count });
    } catch (err) { /* the popup can still ask */ }
  }

  function pump() {
    try {
      if (pumpTimer || inflight || !settings.enabled) return;
      var now = Date.now();
      while (queue.length) {
        var verdict = limiter.canRequest(now);
        if (!verdict.ok) {
          var wait = Math.min(Math.max(verdict.retryAfterMs || 250, 50), 60000);
          pumpTimer = setTimeout(function () {
            pumpTimer = null;
            pump();
          }, wait);
          return;
        }
        var key = queue.shift();
        delete queued[key];
        if (cache.get(key, now)) continue;
        inflight = key;
        limiter.recordSent(now);
        inflightTimer = setTimeout(function () {
          if (inflight !== key) return;
          try { cache.set(key, { status: "error" }, Date.now()); } catch (err) {}
          recordLookup({
            at: Date.now(),
            username: key,
            country: null,
            status: "error",
            detail: "timed out"
          });
          schedulePersist();
          finishInflight();
        }, 40000);
        recordLookup({
          at: Date.now(),
          username: key,
          country: null,
          status: "pending",
          detail: "sent"
        });
        postToPage({ type: "lookup", username: key, query: query });
        return;
      }
    } catch (err) {
      inflight = "";
    }
  }

  document.addEventListener("click", function (event) {
    try {
      var collapsed = event.target && event.target.closest && event.target.closest("[data-xcf-collapsed='1']");
      if (!collapsed) return;
      event.preventDefault();
      event.stopPropagation();
      var user = collapsed.getAttribute("data-xcf-user") || "";
      if (user) collapsed.setAttribute("data-xcf-revealed", user.toLowerCase());
      clearMarks(collapsed);
      collapsed.setAttribute("data-xcf-sig", "");
      scheduleScan();
    } catch (err) { /* a normal click is safer than a broken filter */ }
  }, true);

  try {
    var observer = new MutationObserver(function (mutations) {
      try {
        var needsFull = false;
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          if (!added || !added.length) {
            var target = mutations[i].target;
            if (target && target.nodeType !== 1) target = target.parentElement;
            var post = target && target.closest && target.closest(POST_SELECTOR);
            if (post && post.matches && post.matches('[data-href*="/status/"]') && post.closest("article")) {
              post = post.closest("article");
            }
            if (post && isNestedArticle(post) && post.parentElement) {
              post = post.parentElement.closest("article") || post;
            }
            if (post && !isNestedArticle(post)) {
              try { applyPost(post); } catch (err) {}
            }
            continue;
          }
          if (added.length > 30) needsFull = true;
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (!node || node.nodeType !== 1) continue;
            if (needsFull) break;
            eachPost(node, function (post) {
              try { applyPost(post); } catch (err) {}
            });
          }
        }
        if (needsFull) scheduleScan();
        else reportCount();
      } catch (err) { scheduleScan(); }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (err) { /* we'll still scan on load */ }

  try { chrome.storage.onChanged.addListener(function (changes, area) {
    try {
      if (area === "sync" && changes[XCF.STORAGE_KEYS.settings]) {
        settings = XCF.sanitizeSettings(changes[XCF.STORAGE_KEYS.settings].newValue);
        if (!settings.enabled) {
          queue = [];
          queued = Object.create(null);
          clearAllMarks();
          lastCount = -1;
          reportCount();
        }
        var marked = document.querySelectorAll("[data-xcf-sig]");
        for (var i = 0; i < marked.length; i++) marked[i].setAttribute("data-xcf-sig", "");
        scheduleScan();
        pump();
      }
      if (area === "local" && changes[XCF.STORAGE_KEYS.pause]) {
        applyPause(changes[XCF.STORAGE_KEYS.pause].newValue);
      }
      if (area === "local" && changes[XCF.STORAGE_KEYS.cache] && !writingCache) {
        cache.bulkLoad(changes[XCF.STORAGE_KEYS.cache].newValue || [], Date.now());
        scheduleScan();
      }
    } catch (err) { /* keep the last good settings */ }
  });

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || message.type !== "getHiddenCount") return false;
    try {
      sendResponse({
        ok: true,
        count: document.querySelectorAll("[data-xcf-hidden='1']").length,
        enabled: settings.enabled === true,
        userDisabled: settings.userDisabled === true,
        allowlist: Array.isArray(settings.allowlist) ? settings.allowlist.slice(0, 12) : [],
        log: log.slice(0, 12)
      });
    } catch (err) {
      sendResponse({ ok: true, count: 0, enabled: false });
    }
    return false;
  });
  } catch (err) { /* storage listeners are optional; lookups still fail open */ }

  loadState();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scheduleScan);
  } else {
    scheduleScan();
  }
  window.addEventListener("load", scheduleScan);
})();
