(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // The page attribute is removed after the first reply so it is not left in
  // the DOM. Lookups that arrive later must still match the token the hook
  // already cached. An empty attribute alone is not a reason to drop them.
  function acceptChannelToken(cached, attribute, presented) {
    var expected = cached || attribute || "";
    if (!expected || presented == null || String(presented) !== String(expected)) return "";
    return String(expected);
  }

  return { acceptChannelToken: acceptChannelToken };
});
