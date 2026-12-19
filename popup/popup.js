(function () {
  "use strict";

  var enabledInput = document.getElementById("enabled");
  var countNode = document.getElementById("count");
  var allowNode = document.getElementById("allow");
  var logNode = document.getElementById("log");
  var logEmpty = document.getElementById("log-empty");
  var optionsButton = document.getElementById("options");
  var storageKey = XCF.STORAGE_KEYS.settings;

  function setCountMessage(text) {
    countNode.textContent = text;
  }

  function describeAllowlist(allowlist) {
    var list = Array.isArray(allowlist) ? allowlist : [];
    if (!list.length) return "No countries allowed yet.";
    var shown = list.slice(0, 6).join(", ");
    if (list.length > 6) shown += "…";
    return "Allowing " + shown + ".";
  }

  function renderLog(entries) {
    var rows = XCF.appendLookup(entries || [], null, 8);
    logNode.textContent = "";
    logEmpty.hidden = rows.length > 0;
    if (!rows.length) {
      logEmpty.textContent = "No lookups yet. A failure here is why a post stays visible.";
      return;
    }
    rows.forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = XCF.formatLookup(entry);
      logNode.appendChild(item);
    });
  }

  function loadToggle() {
    chrome.storage.sync.get(storageKey, function (data) {
      if (chrome.runtime.lastError) {
        setCountMessage("Settings could not be read. Posts stay visible.");
        return;
      }
      var settings = XCF.sanitizeSettings(data && data[storageKey]);
      enabledInput.checked = settings.enabled === true;
      allowNode.textContent = describeAllowlist(settings.allowlist);
    });
    chrome.storage.local.get(XCF.STORAGE_KEYS.log, function (data) {
      if (chrome.runtime.lastError) return;
      renderLog(data && data[XCF.STORAGE_KEYS.log]);
    });
  }

  enabledInput.addEventListener("change", function () {
    chrome.storage.sync.get(storageKey, function (data) {
      var settings = XCF.sanitizeSettings(data && data[storageKey]);
      settings.userDisabled = enabledInput.checked !== true;
      settings.enabled = enabledInput.checked === true;
      var clean = XCF.sanitizeSettings(settings);
      chrome.storage.sync.set({ [storageKey]: clean }, function () {
        if (chrome.runtime.lastError) {
          setCountMessage("Could not save the toggle. Posts stay as they were.");
          return;
        }
        enabledInput.checked = clean.enabled === true;
        allowNode.textContent = describeAllowlist(clean.allowlist);
      });
    });
  });

  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    var tab = tabs && tabs[0];
    if (!tab || tab.id == null) {
      setCountMessage("Open x.com to filter this page.");
      return;
    }
    chrome.tabs.sendMessage(tab.id, { type: "getHiddenCount" }, function (response) {
      if (chrome.runtime.lastError || !response || !response.ok) {
        setCountMessage("Open x.com to filter this page.");
        return;
      }
      var count = Number(response.count) || 0;
      var noun = count === 1 ? "post" : "posts";
      var line = count + " " + noun + " hidden on this page.";
      line = (response.enabled ? "Filtering is on. " : "Filtering is off. ") + line;
      setCountMessage(line);
      if (Array.isArray(response.allowlist)) allowNode.textContent = describeAllowlist(response.allowlist);
      if (Array.isArray(response.log)) renderLog(response.log);
    });
  });

  optionsButton.addEventListener("click", function () {
    chrome.runtime.openOptionsPage();
  });

  loadToggle();
})();
