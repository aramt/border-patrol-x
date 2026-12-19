const { test } = require("node:test");
const assert = require("node:assert/strict");
const { usernameFromUrl } = require("../src/paths.js");

test("profile and status links yield the author handle", () => {
  assert.equal(usernameFromUrl("/jack", "https://x.com/home"), "jack");
  assert.equal(usernameFromUrl("https://x.com/Jack/status/123"), "Jack");
  assert.equal(usernameFromUrl("https://twitter.com/@ada"), "ada");
  assert.equal(usernameFromUrl("https://mobile.x.com/some_user"), "some_user");
});

test("product routes, mentions of other sites, and junk are ignored", () => {
  assert.equal(usernameFromUrl("/home", "https://x.com/"), null);
  assert.equal(usernameFromUrl("/search?q=cats", "https://x.com/"), null);
  assert.equal(usernameFromUrl("/i/status/1", "https://x.com/"), null);
  assert.equal(usernameFromUrl("/hashtag/news", "https://x.com/"), null);
  assert.equal(usernameFromUrl("https://example.com/jack"), null);
  assert.equal(usernameFromUrl("not a url"), null);
  assert.equal(usernameFromUrl("/thisnameiswaytoolong"), null);
});
