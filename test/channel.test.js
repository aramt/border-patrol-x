const { test } = require("node:test");
const assert = require("node:assert/strict");
const { acceptChannelToken } = require("../src/channel.js");

test("a cached token still accepts lookups after the DOM attribute is removed", () => {
  assert.equal(acceptChannelToken("abc", "", "abc"), "abc");
  assert.equal(acceptChannelToken("abc", null, "abc"), "abc");
});

test("the live attribute is accepted before the hook has cached it", () => {
  assert.equal(acceptChannelToken("", "abc", "abc"), "abc");
});

test("a missing or mismatched token is dropped", () => {
  assert.equal(acceptChannelToken("", "", "abc"), "");
  assert.equal(acceptChannelToken("abc", "abc", "other"), "");
  assert.equal(acceptChannelToken("", "", ""), "");
});
