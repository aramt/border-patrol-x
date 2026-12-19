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

  function show(reason, countryLabel) {
    return {
      action: "show",
      countryLabel: countryLabel || null,
      reason: reason,
      label: null
    };
  }

  function placeholderLabel(countryLabel) {
    var name = countryLabel && String(countryLabel).trim() ? String(countryLabel).trim() : "unknown";
    return "hidden: account based in " + name + " — show";
  }

  function filtered(presentation, countryLabel, reason) {
    var mode = presentation === "hide" ? "hide" : "collapse";
    return {
      action: mode,
      countryLabel: countryLabel || "unknown",
      reason: reason,
      label: placeholderLabel(countryLabel)
    };
  }

  function sameCountry(allowlist, canonical) {
    if (!canonical || !canonical.key) return false;
    for (var i = 0; i < allowlist.length; i++) {
      var entry = getCountries().canonicalize(allowlist[i]);
      if (entry && entry.key && entry.key === canonical.key) return true;
    }
    return false;
  }

  // Decide what to do with one post.
  // status: "known" | "unknown" | "error" | "pending"
  // Errors and in-flight lookups always show the post (fail open).
  function decide(input) {
    try {
      if (!input || input.enabled !== true) return show("disabled");
      var presentation = input.presentation === "hide" ? "hide" : "collapse";
      var status = input.status;
      if (!status) {
        status = input.country == null || String(input.country).trim() === "" ? "unknown" : "known";
      }
      if (status === "error" || status === "pending") return show("fail-open");
      if (!Array.isArray(input.allowlist)) return show("fail-open");

      var canonical = getCountries().canonicalize(input.country);
      if (
        status === "unknown" ||
        !canonical ||
        canonical.kind === "empty" ||
        !canonical.label
      ) {
        if (input.unknownCountry === "hide") return filtered(presentation, "unknown", "unknown");
        return show("unknown-allowed");
      }

      if (sameCountry(input.allowlist, canonical)) return show("allowed", canonical.label);
      return filtered(presentation, canonical.label, "not-allowed");
    } catch (err) {
      return show("fail-open");
    }
  }

  return {
    decide: decide,
    placeholderLabel: placeholderLabel
  };
});
