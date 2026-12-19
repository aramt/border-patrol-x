(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // First path segments X uses for product routes, not accounts.
  var RESERVED = {
    home: true,
    explore: true,
    search: true,
    notifications: true,
    messages: true,
    settings: true,
    i: true,
    compose: true,
    login: true,
    signup: true,
    tos: true,
    privacy: true,
    intent: true,
    share: true,
    hashtag: true,
    jobs: true,
    communities: true,
    premium: true,
    live: true,
    topics: true,
    lists: true,
    bookmarks: true,
    display: true,
    account: true,
    logout: true,
    oauth: true,
    about: true,
    download: true,
    help: true,
    rules: true,
    following: true,
    followers: true,
    verified_followers: true,
    highlights: true,
    articles: true,
    media: true,
    likes: true,
    with_replies: true,
    analytics: true,
    status: true,
    photo: true,
    video: true,
    moments: true,
    fleets: true,
    spaces: true,
    broadcasts: true,
    directory: true,
    onboarding: true,
    welcome: true
  };

  function usernameFromUrl(href, base) {
    try {
      if (href == null) return null;
      var url = new URL(String(href), base || "https://x.com");
      var host = url.hostname.replace(/^www\./i, "").toLowerCase();
      if (host && !/^(?:mobile\.)?(?:x|twitter)\.com$/.test(host)) return null;
      var parts = url.pathname.split("/").filter(Boolean);
      if (!parts.length) return null;
      var first = parts[0];
      try { first = decodeURIComponent(first); } catch (err) { /* keep raw */ }
      if (first.charAt(0) === "@") first = first.slice(1);
      if (!/^[A-Za-z0-9_]{1,15}$/.test(first)) return null;
      if (RESERVED[first.toLowerCase()]) return null;
      return first;
    } catch (err) {
      return null;
    }
  }

  return { usernameFromUrl: usernameFromUrl };
});
