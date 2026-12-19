/* global XCF */
importScripts(
  "../src/countries.js",
  "../src/settings.js",
  "../src/queryId.js",
  "../src/debugLog.js"
);

var KEYS = XCF.STORAGE_KEYS;

function storageError() {
  return chrome.runtime.lastError ? String(chrome.runtime.lastError.message || "storage error") : "";
}

chrome.runtime.onInstalled.addListener(function () {
  try {
    chrome.storage.sync.get(KEYS.settings, function (data) {
      if (storageError()) return;
      var raw = data && data[KEYS.settings];
      var clean = XCF.sanitizeSettings(raw);
      if (!raw || raw.enabled !== clean.enabled || raw.userDisabled !== clean.userDisabled) {
        chrome.storage.sync.set({ [KEYS.settings]: clean });
      }
    });
  } catch (err) { /* fail open: the page still loads */ }
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  function reply(payload) {
    try { sendResponse(payload); } catch (err) { /* popup closed */ }
  }

  try {
    if (!message || typeof message !== "object") {
      reply({ ok: false });
      return false;
    }

    if (message.type === "getState") {
      chrome.storage.sync.get(KEYS.settings, function (syncData) {
        if (storageError()) {
          reply({
            ok: true,
            settings: XCF.sanitizeSettings(null),
            cache: [],
            seen: [],
            query: null,
            log: []
          });
          return;
        }
        chrome.storage.local.get([KEYS.cache, KEYS.seen, KEYS.query, KEYS.log, KEYS.pause], function (localData) {
          if (storageError()) {
            reply({
              ok: true,
              settings: XCF.sanitizeSettings(syncData && syncData[KEYS.settings]),
              cache: [],
              seen: [],
              query: null,
              log: []
            });
            return;
          }
          reply({
            ok: true,
            settings: XCF.sanitizeSettings(syncData && syncData[KEYS.settings]),
            cache: Array.isArray(localData[KEYS.cache]) ? localData[KEYS.cache] : [],
            seen: Array.isArray(localData[KEYS.seen]) ? localData[KEYS.seen] : [],
            query: localData[KEYS.query] && XCF.isQueryId(localData[KEYS.query].id) ? localData[KEYS.query] : null,
            log: XCF.appendLookup(localData[KEYS.log] || [], null, 20),
            pause: Number(localData[KEYS.pause]) || 0
          });
        });
      });
      return true;
    }

    if (message.type === "setSettings") {
      var settings = XCF.sanitizeSettings(message.settings);
      chrome.storage.sync.set({ [KEYS.settings]: settings }, function () {
        reply({ ok: !storageError(), settings: settings });
      });
      return true;
    }

    if (message.type === "setCache") {
      var cache = Array.isArray(message.cache) ? message.cache.slice(0, 5000) : [];
      chrome.storage.local.set({ [KEYS.cache]: cache }, function () {
        reply({ ok: !storageError() });
      });
      return true;
    }

    if (message.type === "setSeen") {
      var seen = Array.isArray(message.seen) ? message.seen.filter(function (label) {
        return typeof label === "string" && label.trim() && label.length <= 80;
      }).slice(0, 100) : [];
      chrome.storage.local.set({ [KEYS.seen]: seen }, function () {
        reply({ ok: !storageError() });
      });
      return true;
    }

    if (message.type === "setQuery") {
      var query = null;
      if (message.query && XCF.isQueryId(message.query.id)) {
        query = {
          id: message.query.id,
          host: message.query.host === "api" ? "api" : "web"
        };
      }
      chrome.storage.local.set({ [KEYS.query]: query }, function () {
        reply({ ok: !storageError(), query: query });
      });
      return true;
    }

    if (message.type === "setLog") {
      var lookupLog = XCF.appendLookup(message.log, null, 20);
      chrome.storage.local.set({ [KEYS.log]: lookupLog }, function () {
        reply({ ok: !storageError() });
      });
      return true;
    }

    if (message.type === "setPause") {
      // Lookups pause in every x.com tab until X's quota window resets.
      var until = Math.min(Number(message.until) || 0, Date.now() + 20 * 60 * 1000);
      chrome.storage.local.set({ [KEYS.pause]: until > Date.now() ? until : 0 }, function () {
        reply({ ok: !storageError() });
      });
      return true;
    }

    if (message.type === "clearCache") {
      chrome.storage.local.set({ [KEYS.cache]: [] }, function () {
        reply({ ok: !storageError() });
      });
      return true;
    }

    if (message.type === "hiddenCount") {
      var count = Math.max(0, Math.min(999, Number(message.count) || 0));
      var text = count > 0 ? String(count) : "";
      try {
        if (sender.tab && sender.tab.id != null) {
          chrome.action.setBadgeText({ text: text, tabId: sender.tab.id });
          chrome.action.setBadgeBackgroundColor({ color: "#536471", tabId: sender.tab.id });
        }
      } catch (err) { /* badge is optional */ }
      reply({ ok: true });
      return false;
    }

    reply({ ok: false });
    return false;
  } catch (err) {
    reply({ ok: false });
    return false;
  }
});
