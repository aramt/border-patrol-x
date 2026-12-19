(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var countriesApi = null;

  function getCountries() {
    if (countriesApi) return countriesApi;
    if (typeof module === "object" && module.exports && typeof require === "function") {
      countriesApi = require("./countries.js");
      return countriesApi;
    }
    countriesApi = (typeof globalThis !== "undefined" && globalThis.XCF) || {};
    return countriesApi;
  }

  var DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    userDisabled: false,
    presentation: "collapse",
    unknownCountry: "allow",
    allowlist: Object.freeze([])
  });

  var STORAGE_KEYS = {
    settings: "xcfSettings",
    cache: "xcfCache",
    seen: "xcfSeen",
    query: "xcfQuery",
    log: "xcfLog",
    pause: "xcfPause"
  };

  function freshDefaults() {
    return {
      enabled: false,
      userDisabled: false,
      presentation: "collapse",
      unknownCountry: "allow",
      allowlist: []
    };
  }

  function sanitizeSettings(raw) {
    try {
      var src = raw && typeof raw === "object" ? raw : {};
      var allowlist = [];
      var seen = Object.create(null);
      var incoming = Array.isArray(src.allowlist) ? src.allowlist : [];
      for (var i = 0; i < incoming.length; i++) {
        if (incoming[i] == null) continue;
        var canonical = getCountries().canonicalize(incoming[i]);
        if (!canonical || canonical.kind === "empty" || !canonical.label || !canonical.key) continue;
        if (canonical.label.length > 80) continue;
        if (seen[canonical.key]) continue;
        seen[canonical.key] = true;
        allowlist.push(canonical.known ? canonical.label : String(incoming[i]).trim());
      }
      // A saved allowlist turns filtering on. userDisabled is set only when
      // the user turns the switch off, and that choice stays off.
      var userDisabled = src.userDisabled === true;
      var enabled = userDisabled ? false : (allowlist.length > 0 || src.enabled === true);
      return {
        enabled: enabled,
        userDisabled: userDisabled,
        presentation: src.presentation === "hide" ? "hide" : "collapse",
        unknownCountry: src.unknownCountry === "hide" ? "hide" : "allow",
        allowlist: allowlist
      };
    } catch (err) {
      return freshDefaults();
    }
  }

  return {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    STORAGE_KEYS: STORAGE_KEYS,
    sanitizeSettings: sanitizeSettings
  };
});
