const { test } = require("node:test");
const assert = require("node:assert/strict");
const { decide, placeholderLabel } = require("../src/filter.js");
const countries = require("../src/countries.js");

function base(overrides) {
  return Object.assign({
    enabled: true,
    presentation: "collapse",
    unknownCountry: "allow",
    allowlist: ["United States", "South Asia"],
    country: "United States",
    status: "known"
  }, overrides);
}

test("allowed countries and their aliases stay visible", () => {
  assert.equal(decide(base()).action, "show");
  assert.equal(decide(base()).reason, "allowed");
  assert.equal(decide(base({ country: "USA" })).action, "show");
  assert.equal(decide(base({ country: "usa", allowlist: ["United States"] })).reason, "allowed");
  assert.equal(decide(base({ country: "South Asia" })).action, "show");
  assert.equal(decide(base({
    country: "Türkiye",
    allowlist: ["Turkey"]
  })).reason, "allowed");
  assert.equal(decide(base({
    country: "Turkey",
    allowlist: ["Türkiye"]
  })).reason, "allowed");
});

test("allowing USA still filters an account based in Poland", () => {
  const poland = decide(base({
    allowlist: ["USA"],
    country: "Poland"
  }));
  assert.equal(poland.action, "collapse");
  assert.equal(poland.reason, "not-allowed");
  assert.equal(poland.countryLabel, "Poland");
  assert.equal(poland.label, "hidden: account based in Poland — show");

  const unitedStates = decide(base({
    allowlist: ["USA"],
    country: "United States"
  }));
  assert.equal(unitedStates.action, "show");
  assert.equal(unitedStates.reason, "allowed");
});

test("countries outside the allowlist collapse or hide", () => {
  const collapsed = decide(base({ country: "Germany" }));
  assert.equal(collapsed.action, "collapse");
  assert.equal(collapsed.reason, "not-allowed");
  assert.equal(collapsed.countryLabel, "Germany");
  assert.equal(collapsed.label, "hidden: account based in Germany — show");

  const hidden = decide(base({ country: "Germany", presentation: "hide" }));
  assert.equal(hidden.action, "hide");
  assert.equal(hidden.label, placeholderLabel("Germany"));

  const region = decide(base({ country: "Europe" }));
  assert.equal(region.action, "collapse");
  assert.equal(region.label, "hidden: account based in Europe — show");
});

test("an empty allowlist filters every known country", () => {
  const result = decide(base({ allowlist: [], country: "Japan" }));
  assert.equal(result.action, "collapse");
  assert.equal(result.reason, "not-allowed");
});

test("unknown countries follow the setting and default to allow", () => {
  assert.equal(decide(base({ country: null, status: "unknown" })).reason, "unknown-allowed");
  assert.equal(decide(base({ country: "", status: "unknown" })).action, "show");
  const hidden = decide(base({
    country: null,
    status: "unknown",
    unknownCountry: "hide",
    presentation: "hide"
  }));
  assert.equal(hidden.action, "hide");
  assert.equal(hidden.label, "hidden: account based in unknown — show");
});

test("lookup errors and pending lookups fail open", () => {
  for (const status of ["error", "pending"]) {
    const result = decide(base({
      status,
      country: "Germany",
      unknownCountry: "hide",
      presentation: "hide"
    }));
    assert.equal(result.action, "show", status);
    assert.equal(result.reason, "fail-open");
  }
});

test("filtering stays off until the extension is enabled", () => {
  const result = decide(base({ enabled: false, country: "Germany", allowlist: [] }));
  assert.equal(result.action, "show");
  assert.equal(result.reason, "disabled");
});

test("a broken allowlist or a throwing canonicalizer fails open", () => {
  assert.equal(decide(base({ allowlist: null, country: "Germany" })).reason, "fail-open");
  const original = countries.canonicalize;
  countries.canonicalize = () => {
    throw new Error("boom");
  };
  try {
    const result = decide(base({ country: "Germany" }));
    assert.equal(result.action, "show");
    assert.equal(result.reason, "fail-open");
  } finally {
    countries.canonicalize = original;
  }
});

test("alias countries use the canonical label in the placeholder", () => {
  const result = decide(base({ country: "Vietnam", allowlist: ["Japan"] }));
  assert.equal(result.countryLabel, "Viet Nam");
  assert.equal(result.label, "hidden: account based in Viet Nam — show");
});
