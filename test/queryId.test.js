const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  extractQueryId,
  extractQueryIdFromSource,
  orderQueryIds,
  buildLookupPlan,
  lookupShouldStop,
  isQueryId,
  KNOWN_ABOUT_QUERY_IDS
} = require("../src/queryId.js");

test("AboutAccountQuery ids are read from request URLs", () => {
  const url = "https://x.com/i/api/graphql/zs_jFPFT78rBpXv9Z3U2YQ/AboutAccountQuery?variables=%7B%7D";
  assert.equal(extractQueryId(url), "zs_jFPFT78rBpXv9Z3U2YQ");
  assert.equal(extractQueryId("https://api.x.com/graphql/3M2SBIjPPDiTvMXkIWTx_w/AboutAccountQuery"), "3M2SBIjPPDiTvMXkIWTx_w");
  assert.equal(extractQueryId("https://x.com/i/api/graphql/abc/HomeTimeline"), null);
  assert.equal(extractQueryId("https://example.com/graphql/not-an-id/AboutAccountQuery"), null);
});

test("query ids can be recovered from a bundle snippet", () => {
  const source = 'e.exports={queryId:"XRqGa7EeokUU5kppkh13EA",operationName:"AboutAccountQuery",operationType:"query"}';
  assert.equal(extractQueryIdFromSource(source), "XRqGa7EeokUU5kppkh13EA");
  assert.equal(extractQueryIdFromSource("nope"), null);
});

test("preferred ids lead, rejected ids drop out, known ids fill the rest", () => {
  assert.equal(isQueryId("short"), false);
  assert.equal(isQueryId(KNOWN_ABOUT_QUERY_IDS[0]), true);
  const ordered = orderQueryIds(
    "zs_jFPFT78rBpXv9Z3U2YQ",
    KNOWN_ABOUT_QUERY_IDS,
    ["XRqGa7EeokUU5kppkh13EA"]
  );
  assert.equal(ordered[0], "zs_jFPFT78rBpXv9Z3U2YQ");
  assert.equal(ordered.includes("XRqGa7EeokUU5kppkh13EA"), false);
  assert.equal(ordered.includes("3M2SBIjPPDiTvMXkIWTx_w"), true);
  assert.equal(new Set(ordered).size, ordered.length);
});

test("lookup plans stay short and stick to a resolved query id", () => {
  const resolved = buildLookupPlan({
    resolved: { id: "zs_jFPFT78rBpXv9Z3U2YQ", host: "web" }
  });
  assert.deepEqual(resolved, [{
    id: "zs_jFPFT78rBpXv9Z3U2YQ",
    host: "web",
    key: "zs_jFPFT78rBpXv9Z3U2YQ@web"
  }]);

  const discovery = buildLookupPlan({
    observed: [{ id: "XRqGa7EeokUU5kppkh13EA", host: "api" }],
    rejected: ["3M2SBIjPPDiTvMXkIWTx_w@web"]
  });
  assert.ok(discovery.length > 0);
  assert.ok(discovery.length <= 6);
  assert.equal(discovery[0].id, "XRqGa7EeokUU5kppkh13EA");
  assert.equal(discovery[0].host, "api");
  assert.equal(discovery.some((item) => item.key === "3M2SBIjPPDiTvMXkIWTx_w@web"), false);
  assert.equal(new Set(discovery.map((item) => item.key)).size, discovery.length);
});

test("the rebuilt client tries api.x.com before the classic web ids", () => {
  const plan = buildLookupPlan({ client: "new" });
  assert.equal(plan[0].id, "3M2SBIjPPDiTvMXkIWTx_w");
  assert.equal(plan[0].host, "api");
  assert.equal(plan.some((item) => item.key === "XRqGa7EeokUU5kppkh13EA@web"), true);
  assert.ok(plan.length <= 6);
});

test("a generic HTTP error does not stop the lookup plan", () => {
  assert.equal(lookupShouldStop("rateLimit"), true);
  assert.equal(lookupShouldStop("auth"), true);
  assert.equal(lookupShouldStop("bad-query"), false);
  assert.equal(lookupShouldStop("error"), false);
  assert.equal(lookupShouldStop("ok"), false);
});
