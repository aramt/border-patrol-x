(function () {
  "use strict";

  var settings = XCF.sanitizeSettings(null);
  var seen = [];
  var savedTimer = null;
  var enabledInput = document.getElementById("enabled");
  var searchInput = document.getElementById("search");
  var choices = document.getElementById("choices");
  var warning = document.getElementById("empty-warning");
  var saved = document.getElementById("saved");
  var presentationInputs = document.querySelectorAll('input[name="presentation"]');
  var unknownInputs = document.querySelectorAll('input[name="unknown"]');

  function showSaved(text) {
    saved.textContent = text || "Saved";
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(function () { saved.textContent = ""; }, 1500);
  }

  function persist(quiet) {
    var clean = XCF.sanitizeSettings(settings);
    settings = clean;
    enabledInput.checked = settings.enabled === true;
    chrome.storage.sync.set({
      [XCF.STORAGE_KEYS.settings]: clean
    }, function () {
      if (chrome.runtime.lastError) {
        saved.textContent = "Could not save. Your previous allowlist is still in effect.";
        return;
      }
      if (!quiet) showSaved("Saved");
      renderWarning();
    });
  }

  function renderLog(entries) {
    var list = document.getElementById("log");
    var empty = document.getElementById("log-empty");
    var rows = XCF.appendLookup(entries || [], null, 20);
    list.textContent = "";
    empty.hidden = rows.length > 0;
    rows.forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = XCF.formatLookup(entry);
      list.appendChild(item);
    });
  }

  function renderWarning() {
    warning.hidden = !(settings.enabled && settings.allowlist.length === 0);
  }

  function isAllowed(label) {
    var wanted = XCF.canonicalize(label);
    for (var i = 0; i < settings.allowlist.length; i++) {
      if (XCF.canonicalize(settings.allowlist[i]).key === wanted.key) return true;
    }
    return false;
  }

  function setAllowed(label, allowed, shouldPersist) {
    var canonical = XCF.canonicalize(label);
    var stored = canonical.known ? canonical.label : String(label).trim();
    var next = [];
    var seenKeys = Object.create(null);
    settings.allowlist.forEach(function (entry) {
      var current = XCF.canonicalize(entry);
      if (!current.key || current.key === canonical.key || seenKeys[current.key]) return;
      seenKeys[current.key] = true;
      next.push(current.known ? current.label : entry);
    });
    if (allowed && canonical.key && !seenKeys[canonical.key]) next.push(stored);
    settings.allowlist = next;
    if (shouldPersist !== false) persist();
  }

  function visibleLabels() {
    var query = searchInput.value;
    var matches = Object.create(null);
    XCF.searchChoices(query).forEach(function (choice) {
      matches[choice.label] = true;
    });
    var q = XCF.normalizeKey(query);
    seen.forEach(function (label) {
      var canonical = XCF.canonicalize(label);
      if (canonical.known) return;
      if (!q || XCF.normalizeKey(label).indexOf(q) !== -1) matches[label] = true;
    });
    return matches;
  }

  function addChoice(list, label, kind) {
    var row = document.createElement("label");
    row.setAttribute("data-label", label);
    row.setAttribute("data-kind", kind);
    var box = document.createElement("input");
    box.type = "checkbox";
    box.checked = isAllowed(label);
    box.addEventListener("change", function () {
      setAllowed(label, box.checked);
    });
    var text = document.createElement("span");
    text.textContent = label;
    row.appendChild(box);
    row.appendChild(text);
    list.appendChild(row);
  }

  function addGroup(title, items, kind) {
    if (!items.length) return;
    var group = document.createElement("section");
    group.className = "group";
    var heading = document.createElement("h2");
    heading.textContent = title;
    var list = document.createElement("div");
    list.className = "choice-list";
    items.forEach(function (label) { addChoice(list, label, kind); });
    group.appendChild(heading);
    group.appendChild(list);
    choices.appendChild(group);
  }

  function render() {
    choices.replaceChildren();
    var regions = [];
    var countries = [];
    XCF.listChoices().forEach(function (choice) {
      if (choice.kind === "region") regions.push(choice.label);
      else countries.push(choice.label);
    });
    var extras = [];
    var known = Object.create(null);
    regions.concat(countries).forEach(function (label) { known[XCF.normalizeKey(label)] = true; });
    seen.forEach(function (label) {
      var canonical = XCF.canonicalize(label);
      if (!canonical.label || canonical.known || known[canonical.key]) return;
      known[canonical.key] = true;
      extras.push(canonical.label);
    });
    addGroup("Regions X may return", regions, "region");
    addGroup("Countries", countries, "country");
    addGroup("Other labels seen on X", extras, "seen");
    applySearch();
    renderWarning();
  }

  function applySearch() {
    var matches = visibleLabels();
    var rows = choices.querySelectorAll("[data-label]");
    for (var i = 0; i < rows.length; i++) {
      var label = rows[i].getAttribute("data-label");
      rows[i].hidden = !matches[label];
    }
    var groups = choices.querySelectorAll(".group");
    for (var g = 0; g < groups.length; g++) {
      var visible = groups[g].querySelector("[data-label]:not([hidden])");
      groups[g].hidden = !visible;
    }
  }

  function eachVisible(callback) {
    var rows = choices.querySelectorAll("[data-label]");
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].hidden) continue;
      callback(rows[i].getAttribute("data-label"), rows[i].querySelector("input"));
    }
  }

  document.getElementById("select-shown").addEventListener("click", function () {
    eachVisible(function (label, box) {
      if (box) box.checked = true;
      setAllowed(label, true, false);
    });
    persist();
  });

  document.getElementById("clear-shown").addEventListener("click", function () {
    eachVisible(function (label, box) {
      if (box) box.checked = false;
      setAllowed(label, false, false);
    });
    persist();
  });

  document.getElementById("clear-cache").addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: "clearCache" }, function () {
      if (chrome.runtime.lastError) {
        saved.textContent = "Could not clear saved countries.";
        return;
      }
      showSaved("Saved countries cleared");
    });
  });

  enabledInput.addEventListener("change", function () {
    settings.userDisabled = enabledInput.checked !== true;
    settings.enabled = enabledInput.checked === true;
    persist();
  });

  for (var p = 0; p < presentationInputs.length; p++) {
    presentationInputs[p].addEventListener("change", function (event) {
      if (!event.target.checked) return;
      settings.presentation = event.target.value === "hide" ? "hide" : "collapse";
      persist();
    });
  }

  for (var u = 0; u < unknownInputs.length; u++) {
    unknownInputs[u].addEventListener("change", function (event) {
      if (!event.target.checked) return;
      settings.unknownCountry = event.target.value === "hide" ? "hide" : "allow";
      persist();
    });
  }

  searchInput.addEventListener("input", applySearch);

  function applyForm() {
    enabledInput.checked = settings.enabled === true;
    for (var i = 0; i < presentationInputs.length; i++) {
      presentationInputs[i].checked = presentationInputs[i].value === settings.presentation;
    }
    for (var j = 0; j < unknownInputs.length; j++) {
      unknownInputs[j].checked = unknownInputs[j].value === settings.unknownCountry;
    }
    render();
  }

  chrome.storage.sync.get(XCF.STORAGE_KEYS.settings, function (data) {
    var raw = data && data[XCF.STORAGE_KEYS.settings];
    settings = XCF.sanitizeSettings(raw);
    if (raw && (raw.enabled !== settings.enabled || raw.userDisabled !== settings.userDisabled)) {
      persist(true);
    }
    chrome.storage.local.get([XCF.STORAGE_KEYS.seen, XCF.STORAGE_KEYS.log], function (local) {
      seen = local && Array.isArray(local[XCF.STORAGE_KEYS.seen]) ? local[XCF.STORAGE_KEYS.seen] : [];
      renderLog(local && local[XCF.STORAGE_KEYS.log]);
      applyForm();
    });
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "sync" && changes[XCF.STORAGE_KEYS.settings]) {
      var next = XCF.sanitizeSettings(changes[XCF.STORAGE_KEYS.settings].newValue);
      var same = JSON.stringify(next) === JSON.stringify(settings);
      settings = next;
      if (!same) applyForm();
      else renderWarning();
    }
    if (area === "local" && changes[XCF.STORAGE_KEYS.seen]) {
      seen = Array.isArray(changes[XCF.STORAGE_KEYS.seen].newValue)
        ? changes[XCF.STORAGE_KEYS.seen].newValue
        : [];
      render();
    }
    if (area === "local" && changes[XCF.STORAGE_KEYS.log]) {
      renderLog(changes[XCF.STORAGE_KEYS.log].newValue);
    }
  });
})();
