const { test } = require("node:test");
const assert = require("node:assert/strict");
const { extractAccounts, interpretAboutResponse } = require("../src/parse.js");

const aboutResponse = {
  data: {
    user_result_by_screen_name: {
      result: {
        __typename: "User",
        about_profile: {
          account_based_in: "United States",
          location_accurate: true,
          source: "Web"
        },
        core: {
          name: "Developers",
          screen_name: "XDevelopers"
        }
      }
    }
  }
};

test("AboutAccountQuery country is read from about_profile", () => {
  assert.deepEqual(extractAccounts(aboutResponse), [
    { username: "XDevelopers", country: "United States" }
  ]);
  assert.deepEqual(interpretAboutResponse(JSON.stringify(aboutResponse), "xdevelopers"), {
    username: "XDevelopers",
    country: "United States",
    status: "known"
  });
});

test("camelCase about fields and region labels are kept", () => {
  const payload = {
    result: {
      __typename: "User",
      aboutProfile: { accountBasedIn: "South Asia" },
      legacy: { screen_name: "regional" }
    }
  };
  assert.deepEqual(extractAccounts(payload), [
    { username: "regional", country: "South Asia" }
  ]);
  assert.equal(interpretAboutResponse(payload, "regional").country, "South Asia");
});

test("a present about profile with no country is unknown, not an error", () => {
  const payload = {
    data: {
      user_result_by_screen_name: {
        result: {
          __typename: "User",
          about_profile: { account_based_in: null, location_accurate: false },
          core: { screen_name: "ghost" }
        }
      }
    }
  };
  assert.deepEqual(interpretAboutResponse(payload, "ghost"), {
    username: "ghost",
    country: null,
    status: "unknown"
  });
});

test("a user record without about_profile is unknown", () => {
  const payload = {
    data: {
      user_result_by_screen_name: {
        result: {
          __typename: "UserUnavailable",
          core: { screen_name: "hidden" }
        }
      }
    }
  };
  assert.equal(interpretAboutResponse(payload, "@hidden").status, "unknown");
});

test("country does not leak onto a nested account", () => {
  const payload = {
    screen_name: "alice",
    about_profile: { account_based_in: "France" },
    quoted: { legacy: { screen_name: "bob" } }
  };
  assert.deepEqual(extractAccounts(payload), [
    { username: "alice", country: "France" }
  ]);
});

test("sibling country and screen name are not glued together", () => {
  const payload = {
    about_profile: { account_based_in: "France" },
    user: { legacy: { screen_name: "bob" } }
  };
  assert.deepEqual(extractAccounts(payload), []);
});

test("several accounts in one payload are all returned", () => {
  const payload = {
    users: [
      { legacy: { screen_name: "ann" }, about_profile: { account_based_in: "Kenya" } },
      { core: { screen_name: "ben" }, about_profile: { account_based_in: "Europe" } }
    ]
  };
  assert.deepEqual(extractAccounts(payload), [
    { username: "ann", country: "Kenya" },
    { username: "ben", country: "Europe" }
  ]);
});

test("the requested handle is not replaced by some other user in the body", () => {
  const payload = {
    data: {
      user_result_by_screen_name: {
        result: {
          __typename: "User",
          core: { screen_name: "someone" },
          about_profile: { account_based_in: "Japan" }
        }
      }
    }
  };
  assert.equal(interpretAboutResponse(payload, "someoneelse"), null);
});

test("garbage and transport errors do not throw", () => {
  assert.deepEqual(extractAccounts("not json"), []);
  assert.deepEqual(extractAccounts(null), []);
  assert.equal(interpretAboutResponse({ errors: [{ message: "Rate limit" }] }, "ada"), null);
  assert.equal(interpretAboutResponse(undefined, "ada"), null);
});

test("timeline user objects without about data contribute nothing", () => {
  const timeline = {
    data: {
      home: {
        instructions: [{
          entries: [{
            content: {
              itemContent: {
                tweet_results: {
                  result: {
                    core: {
                      user_results: {
                        result: {
                          __typename: "User",
                          legacy: { screen_name: "poster", name: "Poster" }
                        }
                      }
                    }
                  }
                }
              }
            }
          }]
        }]
      }
    }
  };
  assert.deepEqual(extractAccounts(timeline), []);
  assert.equal(interpretAboutResponse(timeline, "poster").status, "unknown");
});
