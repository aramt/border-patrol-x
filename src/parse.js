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
  var MAX_NODES = 20000;
  var MAX_DEPTH = 40;

  function asUsername(value) {
    if (typeof value !== "string") return null;
    var trimmed = value.trim().replace(/^@+/, "");
    if (!USERNAME.test(trimmed)) return null;
    return trimmed;
  }

  function readScreenName(node) {
    var core = node.core;
    var legacy = node.legacy;
    var candidates = [
      core && (core.screen_name || core.screenName),
      legacy && (legacy.screen_name || legacy.screenName),
      node.screen_name,
      node.screenName
    ];
    for (var i = 0; i < candidates.length; i++) {
      var name = asUsername(candidates[i]);
      if (name) return name;
    }
    return null;
  }

  function readAboutCountry(node) {
    var about = node.about_profile || node.aboutProfile;
    if (about && typeof about === "object") {
      var raw = about.account_based_in != null ? about.account_based_in : about.accountBasedIn;
      if (typeof raw === "string" && raw.trim()) return { present: true, value: raw.trim() };
      return { present: true, value: null };
    }
    if (Object.prototype.hasOwnProperty.call(node, "account_based_in") ||
        Object.prototype.hasOwnProperty.call(node, "accountBasedIn")) {
      var direct = node.account_based_in != null ? node.account_based_in : node.accountBasedIn;
      if (typeof direct === "string" && direct.trim()) return { present: true, value: direct.trim() };
      return { present: true, value: null };
    }
    return { present: false, value: null };
  }

  function walk(rootNode, visitor) {
    var nodes = 0;
    function visit(node, depth) {
      if (node == null || typeof node !== "object") return;
      if (nodes++ > MAX_NODES || depth > MAX_DEPTH) return;
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) visit(node[i], depth + 1);
        return;
      }
      visitor(node);
      var keys = Object.keys(node);
      for (var k = 0; k < keys.length; k++) visit(node[keys[k]], depth + 1);
    }
    visit(rootNode, 0);
  }

  function coerce(payload) {
    if (typeof payload === "string") {
      if (!payload || payload.length > 2000000) return null;
      return JSON.parse(payload);
    }
    return payload;
  }

  // Pull { username, country } pairs. Country is null when the about profile
  // is present but has no account_based_in value. Screen name and country
  // must sit on the same object so a nested tweet cannot inherit another
  // user's country.
  function extractAccounts(payload) {
    try {
      var rootNode = coerce(payload);
      if (!rootNode || typeof rootNode !== "object") return [];
      var found = [];
      var seen = Object.create(null);
      walk(rootNode, function (node) {
        var username = readScreenName(node);
        if (!username) return;
        var country = readAboutCountry(node);
        if (!country.present) return;
        var dedupe = username.toLowerCase() + "\0" + (country.value || "");
        if (seen[dedupe]) return;
        seen[dedupe] = true;
        found.push({ username: username, country: country.value });
      });
      return found;
    } catch (err) {
      return [];
    }
  }

  function findScreenName(rootNode) {
    var found = null;
    walk(rootNode, function (node) {
      if (found) return;
      var name = readScreenName(node);
      if (name) found = name;
    });
    return found;
  }

  function hasUserRecord(rootNode) {
    var found = false;
    walk(rootNode, function (node) {
      if (found) return;
      var type = node.__typename || node.typename;
      if (type === "User" || type === "UserUnavailable") found = true;
    });
    return found;
  }

  // Interpret one AboutAccountQuery payload for a requested handle.
  // Returns null when the payload is an error or not an account response,
  // so the caller can fail open instead of caching a bogus country.
  function interpretAboutResponse(payload, requestedUsername) {
    try {
      var rootNode = coerce(payload);
      if (!rootNode || typeof rootNode !== "object") return null;
      var wanted = asUsername(requestedUsername || "");
      var accounts = extractAccounts(rootNode);
      if (wanted) {
        for (var i = 0; i < accounts.length; i++) {
          if (accounts[i].username.toLowerCase() === wanted.toLowerCase()) {
            return {
              username: accounts[i].username,
              country: accounts[i].country,
              status: accounts[i].country ? "known" : "unknown"
            };
          }
        }
        if (accounts.length) return null;
      } else if (accounts.length) {
        return {
          username: accounts[0].username,
          country: accounts[0].country,
          status: accounts[0].country ? "known" : "unknown"
        };
      }

      if (rootNode.errors && !rootNode.data) return null;
      if (!hasUserRecord(rootNode)) return null;
      var screenName = findScreenName(rootNode);
      if (wanted) {
        if (screenName && screenName.toLowerCase() !== wanted.toLowerCase()) return null;
        return { username: screenName || wanted, country: null, status: "unknown" };
      }
      if (!screenName) return null;
      return { username: screenName, country: null, status: "unknown" };
    } catch (err) {
      return null;
    }
  }

  return {
    extractAccounts: extractAccounts,
    interpretAboutResponse: interpretAboutResponse
  };
});
