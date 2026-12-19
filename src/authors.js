(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Lower rank wins. Avatar and the post header beat a permalink, which beats
  // any other profile link (a mention in the text is excluded by the caller).
  var SOURCE_RANK = {
    avatar: 0,
    header: 1,
    status: 2,
    link: 3
  };

  function usernameFromAlt(alt) {
    if (alt == null) return null;
    var text = String(alt).trim();
    var match = text.match(/@([A-Za-z0-9_]{1,15})\b/);
    if (match) return match[1];
    if (/^[A-Za-z0-9_]{1,15}$/.test(text)) return text;
    return null;
  }

  function cleanHandle(value) {
    if (typeof value !== "string") return null;
    var name = value.trim().replace(/^@+/, "");
    if (!/^[A-Za-z0-9_]{1,15}$/.test(name)) return null;
    return name;
  }

  // candidates: { username, source, inQuote, inText }
  // inQuote and inText are never the author of the outer post.
  function pickAuthor(candidates) {
    if (!Array.isArray(candidates)) return null;
    var best = null;
    var bestRank = 99;
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];
      if (!candidate || candidate.inQuote || candidate.inText) continue;
      var name = cleanHandle(candidate.username);
      if (!name) continue;
      var rank = SOURCE_RANK[candidate.source];
      if (rank == null) rank = SOURCE_RANK.link;
      if (rank < bestRank) {
        best = name;
        bestRank = rank;
      }
    }
    return best;
  }

  return {
    usernameFromAlt: usernameFromAlt,
    pickAuthor: pickAuthor
  };
});
