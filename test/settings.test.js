const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeSettings, DEFAULT_SETTINGS } = require("../src/settings.js");

test("defaults allow unknown countries and start disabled", () => {
  assert.deepEqual(sanitizeSettings(undefined), {
    enabled: false,
    userDisabled: false,
    presentation: "collapse",
    unknownCountry: "allow",
    allowlist: []
  });
  assert.equal(DEFAULT_SETTINGS.enabled, false);
  assert.equal(DEFAULT_SETTINGS.userDisabled, false);
  assert.equal(DEFAULT_SETTINGS.unknownCountry, "allow");
  assert.equal(DEFAULT_SETTINGS.presentation, "collapse");
});

test("saving an allowlist turns filtering on, and an explicit off stays off", () => {
  const saved = sanitizeSettings({
    enabled: false,
    allowlist: ["USA"]
  });
  assert.equal(saved.enabled, true);
  assert.equal(saved.userDisabled, false);
  assert.deepEqual(saved.allowlist, ["United States"]);

  const off = sanitizeSettings({
    enabled: false,
    userDisabled: true,
    allowlist: ["USA"]
  });
  assert.equal(off.enabled, false);
  assert.equal(off.userDisabled, true);
  assert.deepEqual(off.allowlist, ["United States"]);
});

test("allowlist entries are canonicalized, aliased, and de-duplicated", () => {
  const settings = sanitizeSettings({
    enabled: true,
    presentation: "hide",
    unknownCountry: "hide",
    allowlist: ["USA", "United States", "turkey", "Türkiye", "South Asia", "Atlantis", "", null]
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.userDisabled, false);
  assert.equal(settings.presentation, "hide");
  assert.equal(settings.unknownCountry, "hide");
  assert.deepEqual(settings.allowlist, [
    "United States",
    "Türkiye",
    "South Asia",
    "Atlantis"
  ]);
});

test("invalid presentation and unknown values fall back safely", () => {
  const settings = sanitizeSettings({
    enabled: "yes",
    presentation: "vanish",
    unknownCountry: "block",
    allowlist: "United States"
  });
  assert.equal(settings.enabled, false);
  assert.equal(settings.userDisabled, false);
  assert.equal(settings.presentation, "collapse");
  assert.equal(settings.unknownCountry, "allow");
  assert.deepEqual(settings.allowlist, []);
});
