const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  canonicalize,
  searchChoices,
  listChoices,
  normalizeKey,
  COUNTRIES,
  REGIONS
} = require("../src/countries.js");

test("every built-in label canonicalizes to itself", () => {
  for (const choice of listChoices()) {
    const result = canonicalize(choice.label);
    assert.equal(result.known, true, choice.label);
    assert.equal(result.label, choice.label);
    assert.equal(result.kind, choice.kind);
  }
});

test("country list covers the UN members people expect to allow", () => {
  assert.ok(COUNTRIES.length >= 190);
  assert.ok(REGIONS.includes("Europe"));
  assert.ok(REGIONS.includes("South Asia"));
  const mustResolve = [
    "United States",
    "United Kingdom",
    "Germany",
    "Japan",
    "India",
    "Brazil",
    "Viet Nam",
    "Türkiye",
    "Czechia",
    "Côte d'Ivoire",
    "South Korea",
    "North Korea",
    "Democratic Republic of the Congo",
    "Congo",
    "Eswatini",
    "Cabo Verde",
    "North Macedonia",
    "Timor-Leste",
    "Palestine",
    "Taiwan",
    "Hong Kong",
    "Macao",
    "Kosovo",
    "Vatican City"
  ];
  for (const name of mustResolve) {
    assert.equal(canonicalize(name).known, true, name);
  }
});

test("USA and dotted abbreviations map to United States", () => {
  for (const alias of ["USA", "usa", "US", "U.S.", "U.S.A.", "America", "United States of America"]) {
    const result = canonicalize(alias);
    assert.equal(result.label, "United States", alias);
    assert.equal(result.kind, "country");
    assert.equal(result.key, normalizeKey("United States"));
  }
});

test("Turkey, Turkiye, and Türkiye are one allowlist country", () => {
  const labels = ["Turkey", "Turkiye", "Türkiye", "türkiye"].map((name) => canonicalize(name).label);
  assert.deepEqual(labels, ["Türkiye", "Türkiye", "Türkiye", "Türkiye"]);
});

test("other common English aliases map onto X labels", () => {
  const cases = [
    ["UK", "United Kingdom"],
    ["Britain", "United Kingdom"],
    ["UAE", "United Arab Emirates"],
    ["Vietnam", "Viet Nam"],
    ["Czech Republic", "Czechia"],
    ["Ivory Coast", "Côte d'Ivoire"],
    ["Burma", "Myanmar"],
    ["Swaziland", "Eswatini"],
    ["Cape Verde", "Cabo Verde"],
    ["Holland", "Netherlands"],
    ["Republic of Korea", "South Korea"],
    ["Russian Federation", "Russia"],
    ["East Asia and Pacific", "East Asia & Pacific"],
    ["Antartica", "Antarctica"],
    ["South-East Asia", "Southeast Asia"],
    ["DRC", "Democratic Republic of the Congo"],
    ["Republic of the Congo", "Congo"]
  ];
  for (const [alias, label] of cases) {
    assert.equal(canonicalize(alias).label, label, alias);
  }
});

test("region labels stay regions and do not collapse into each other", () => {
  assert.equal(canonicalize("Europe").kind, "region");
  assert.equal(canonicalize("South Asia").kind, "region");
  assert.equal(canonicalize("europe").label, "Europe");
  assert.equal(canonicalize("East Asia").label, "East Asia");
  assert.equal(canonicalize("East Asia & Pacific").label, "East Asia & Pacific");
  assert.notEqual(canonicalize("East Asia").key, canonicalize("East Asia & Pacific").key);
  assert.equal(canonicalize("Eastern Europe (Non-EU)").label, "Eastern Europe (Non-EU)");
});

test("unknown X labels are preserved instead of being forced into a country", () => {
  const result = canonicalize("Atlantis");
  assert.equal(result.known, false);
  assert.equal(result.kind, "unlisted");
  assert.equal(result.label, "Atlantis");
});

test("empty country values are empty", () => {
  for (const value of [null, undefined, "", "   "]) {
    const result = canonicalize(value);
    assert.equal(result.kind, "empty");
    assert.equal(result.label, null);
  }
});

test("search finds countries by alias and regions by partial name", () => {
  const usa = searchChoices("USA").map((choice) => choice.label);
  assert.ok(usa.includes("United States"));
  assert.equal(usa.includes("Austria"), false);

  const turkey = searchChoices("turkey").map((choice) => choice.label);
  assert.deepEqual(turkey, ["Türkiye"]);

  const south = searchChoices("south").map((choice) => choice.label);
  assert.ok(south.includes("South Asia"));
  assert.ok(south.includes("South Africa"));
  assert.ok(south.includes("South Korea"));

  assert.equal(searchChoices("").length, listChoices().length);
});

test("Korea alone is not silently treated as South Korea", () => {
  const result = canonicalize("Korea");
  assert.notEqual(result.label, "South Korea");
});
