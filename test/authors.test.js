const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pickAuthor, usernameFromAlt } = require("../src/authors.js");

test("avatar alt text yields the handle", () => {
  assert.equal(usernameFromAlt("@Eigennvoid"), "Eigennvoid");
  assert.equal(usernameFromAlt("Photo of @Eigennvoid, verified"), "Eigennvoid");
  assert.equal(usernameFromAlt("not a handle"), null);
});

test("the new timeline prefers the avatar over a mention or permalink", () => {
  const author = pickAuthor([
    { username: "SomeoneElse", source: "link", inText: true },
    { username: "Quoted", source: "avatar", inQuote: true },
    { username: "Eigennvoid", source: "status" },
    { username: "Eigennvoid", source: "avatar" }
  ]);
  assert.equal(author, "Eigennvoid");
});

test("a status permalink is used when the new client has no avatar alt", () => {
  assert.equal(pickAuthor([
    { username: "Mentioned", source: "link" },
    { username: "Eigennvoid", source: "status" }
  ]), "Eigennvoid");
});

test("classic header links still win over a stray profile link", () => {
  assert.equal(pickAuthor([
    { username: "Other", source: "link" },
    { username: "Eigennvoid", source: "header" }
  ]), "Eigennvoid");
});

test("quote and text candidates never become the outer author", () => {
  assert.equal(pickAuthor([
    { username: "Quoted", source: "avatar", inQuote: true },
    { username: "Mentioned", source: "header", inText: true }
  ]), null);
});
