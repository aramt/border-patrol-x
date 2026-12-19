(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  var ns = root.XCF || (root.XCF = {});
  Object.assign(ns, api);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // English labels X shows in "About this account", plus region buckets X
  // returns when an account only exposes a coarse location. Aliases fold
  // alternate spellings onto those labels.
  var REGIONS = [
    "Africa",
    "Antarctica",
    "Australasia",
    "Caribbean",
    "Central America",
    "Central Asia",
    "East Asia",
    "East Asia & Pacific",
    "Eastern Europe",
    "Eastern Europe (Non-EU)",
    "Europe",
    "Middle East",
    "North Africa",
    "North America",
    "Oceania",
    "South America",
    "South Asia",
    "Southeast Asia",
    "West Asia"
  ];

  var COUNTRIES = [
    "Afghanistan",
    "Albania",
    "Algeria",
    "Andorra",
    "Angola",
    "Antigua and Barbuda",
    "Argentina",
    "Armenia",
    "Australia",
    "Austria",
    "Azerbaijan",
    "Bahamas",
    "Bahrain",
    "Bangladesh",
    "Barbados",
    "Belarus",
    "Belgium",
    "Belize",
    "Benin",
    "Bhutan",
    "Bolivia",
    "Bosnia and Herzegovina",
    "Botswana",
    "Brazil",
    "Brunei",
    "Bulgaria",
    "Burkina Faso",
    "Burundi",
    "Cabo Verde",
    "Cambodia",
    "Cameroon",
    "Canada",
    "Central African Republic",
    "Chad",
    "Chile",
    "China",
    "Colombia",
    "Comoros",
    "Congo",
    "Costa Rica",
    "Côte d'Ivoire",
    "Croatia",
    "Cuba",
    "Cyprus",
    "Czechia",
    "Democratic Republic of the Congo",
    "Denmark",
    "Djibouti",
    "Dominica",
    "Dominican Republic",
    "Ecuador",
    "Egypt",
    "El Salvador",
    "Equatorial Guinea",
    "Eritrea",
    "Estonia",
    "Eswatini",
    "Ethiopia",
    "Fiji",
    "Finland",
    "France",
    "Gabon",
    "Gambia",
    "Georgia",
    "Germany",
    "Ghana",
    "Greece",
    "Grenada",
    "Guatemala",
    "Guinea",
    "Guinea-Bissau",
    "Guyana",
    "Haiti",
    "Honduras",
    "Hong Kong",
    "Hungary",
    "Iceland",
    "India",
    "Indonesia",
    "Iran",
    "Iraq",
    "Ireland",
    "Israel",
    "Italy",
    "Jamaica",
    "Japan",
    "Jordan",
    "Kazakhstan",
    "Kenya",
    "Kiribati",
    "Kosovo",
    "Kuwait",
    "Kyrgyzstan",
    "Laos",
    "Latvia",
    "Lebanon",
    "Lesotho",
    "Liberia",
    "Libya",
    "Liechtenstein",
    "Lithuania",
    "Luxembourg",
    "Macao",
    "Madagascar",
    "Malawi",
    "Malaysia",
    "Maldives",
    "Mali",
    "Malta",
    "Marshall Islands",
    "Mauritania",
    "Mauritius",
    "Mexico",
    "Micronesia",
    "Moldova",
    "Monaco",
    "Mongolia",
    "Montenegro",
    "Morocco",
    "Mozambique",
    "Myanmar",
    "Namibia",
    "Nauru",
    "Nepal",
    "Netherlands",
    "New Zealand",
    "Nicaragua",
    "Niger",
    "Nigeria",
    "North Korea",
    "North Macedonia",
    "Norway",
    "Oman",
    "Pakistan",
    "Palau",
    "Palestine",
    "Panama",
    "Papua New Guinea",
    "Paraguay",
    "Peru",
    "Philippines",
    "Poland",
    "Portugal",
    "Puerto Rico",
    "Qatar",
    "Romania",
    "Russia",
    "Rwanda",
    "Saint Kitts and Nevis",
    "Saint Lucia",
    "Saint Vincent and the Grenadines",
    "Samoa",
    "San Marino",
    "Sao Tome and Principe",
    "Saudi Arabia",
    "Senegal",
    "Serbia",
    "Seychelles",
    "Sierra Leone",
    "Singapore",
    "Slovakia",
    "Slovenia",
    "Solomon Islands",
    "Somalia",
    "South Africa",
    "South Korea",
    "South Sudan",
    "Spain",
    "Sri Lanka",
    "Sudan",
    "Suriname",
    "Sweden",
    "Switzerland",
    "Syria",
    "Taiwan",
    "Tajikistan",
    "Tanzania",
    "Thailand",
    "Timor-Leste",
    "Togo",
    "Tonga",
    "Trinidad and Tobago",
    "Tunisia",
    "Türkiye",
    "Turkmenistan",
    "Tuvalu",
    "Uganda",
    "Ukraine",
    "United Arab Emirates",
    "United Kingdom",
    "United States",
    "Uruguay",
    "Uzbekistan",
    "Vanuatu",
    "Vatican City",
    "Venezuela",
    "Viet Nam",
    "Yemen",
    "Zambia",
    "Zimbabwe"
  ];

  function normalizeKey(value) {
    return String(value == null ? "" : value)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/&/g, " and ")
      .replace(/['’]/g, "")
      .replace(/[^A-Za-z0-9]+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  var byKey = Object.create(null);
  var kindByKey = Object.create(null);
  var aliasToLabel = Object.create(null);
  var aliasesByLabel = Object.create(null);

  function registerChoice(label, kind) {
    var key = normalizeKey(label);
    byKey[key] = label;
    kindByKey[key] = kind;
  }

  REGIONS.forEach(function (label) {
    registerChoice(label, "region");
  });
  COUNTRIES.forEach(function (label) {
    registerChoice(label, "country");
  });

  function addAlias(from, label) {
    var key = normalizeKey(from);
    if (!key || !byKey[normalizeKey(label)]) return;
    var canonical = byKey[normalizeKey(label)];
    aliasToLabel[key] = canonical;
    var tight = key.replace(/ /g, "");
    if (tight && tight !== key && !byKey[tight]) {
      aliasToLabel[tight] = canonical;
    }
    if (!aliasesByLabel[canonical]) aliasesByLabel[canonical] = [];
    aliasesByLabel[canonical].push(key);
    if (tight && tight !== key) aliasesByLabel[canonical].push(tight);
  }

  [
    ["USA", "United States"],
    ["U.S.", "United States"],
    ["U.S.A.", "United States"],
    ["US", "United States"],
    ["America", "United States"],
    ["United States of America", "United States"],
    ["UK", "United Kingdom"],
    ["U.K.", "United Kingdom"],
    ["Britain", "United Kingdom"],
    ["Great Britain", "United Kingdom"],
    ["United Kingdom of Great Britain and Northern Ireland", "United Kingdom"],
    ["Turkey", "Türkiye"],
    ["Turkiye", "Türkiye"],
    ["UAE", "United Arab Emirates"],
    ["U.A.E.", "United Arab Emirates"],
    ["Russia", "Russia"],
    ["Russian Federation", "Russia"],
    ["South Korea", "South Korea"],
    ["Republic of Korea", "South Korea"],
    ["Korea, Republic of", "South Korea"],
    ["North Korea", "North Korea"],
    ["DPRK", "North Korea"],
    ["Democratic People's Republic of Korea", "North Korea"],
    ["Czech Republic", "Czechia"],
    ["Czechia", "Czechia"],
    ["Vietnam", "Viet Nam"],
    ["Viet Nam", "Viet Nam"],
    ["Laos", "Laos"],
    ["Lao PDR", "Laos"],
    ["Lao People's Democratic Republic", "Laos"],
    ["Syria", "Syria"],
    ["Syrian Arab Republic", "Syria"],
    ["Iran", "Iran"],
    ["Islamic Republic of Iran", "Iran"],
    ["Iran (Islamic Republic of)", "Iran"],
    ["Bolivia", "Bolivia"],
    ["Plurinational State of Bolivia", "Bolivia"],
    ["Bolivia (Plurinational State of)", "Bolivia"],
    ["Venezuela", "Venezuela"],
    ["Bolivarian Republic of Venezuela", "Venezuela"],
    ["Venezuela (Bolivarian Republic of)", "Venezuela"],
    ["Tanzania", "Tanzania"],
    ["United Republic of Tanzania", "Tanzania"],
    ["Moldova", "Moldova"],
    ["Republic of Moldova", "Moldova"],
    ["Moldova (Republic of)", "Moldova"],
    ["Brunei", "Brunei"],
    ["Brunei Darussalam", "Brunei"],
    ["Cape Verde", "Cabo Verde"],
    ["Cabo Verde", "Cabo Verde"],
    ["Swaziland", "Eswatini"],
    ["Eswatini", "Eswatini"],
    ["Macedonia", "North Macedonia"],
    ["North Macedonia", "North Macedonia"],
    ["Republic of North Macedonia", "North Macedonia"],
    ["Palestine", "Palestine"],
    ["State of Palestine", "Palestine"],
    ["Palestinian Territories", "Palestine"],
    ["Ivory Coast", "Côte d'Ivoire"],
    ["Cote d'Ivoire", "Côte d'Ivoire"],
    ["Côte d'Ivoire", "Côte d'Ivoire"],
    ["Myanmar", "Myanmar"],
    ["Burma", "Myanmar"],
    ["East Timor", "Timor-Leste"],
    ["Timor Leste", "Timor-Leste"],
    ["Timor-Leste", "Timor-Leste"],
    ["Vatican", "Vatican City"],
    ["Holy See", "Vatican City"],
    ["Vatican City", "Vatican City"],
    ["Macau", "Macao"],
    ["Macao", "Macao"],
    ["Hong Kong SAR", "Hong Kong"],
    ["Hong Kong", "Hong Kong"],
    ["Taiwan", "Taiwan"],
    ["Republic of China", "Taiwan"],
    ["Holland", "Netherlands"],
    ["The Netherlands", "Netherlands"],
    ["Netherlands", "Netherlands"],
    ["Netherlands (Kingdom of the)", "Netherlands"],
    ["The Bahamas", "Bahamas"],
    ["Bahamas", "Bahamas"],
    ["The Gambia", "Gambia"],
    ["Gambia", "Gambia"],
    ["Micronesia", "Micronesia"],
    ["Federated States of Micronesia", "Micronesia"],
    ["Micronesia (Federated States of)", "Micronesia"],
    ["DRC", "Democratic Republic of the Congo"],
    ["DR Congo", "Democratic Republic of the Congo"],
    ["Congo-Kinshasa", "Democratic Republic of the Congo"],
    ["Democratic Republic of the Congo", "Democratic Republic of the Congo"],
    ["Republic of the Congo", "Congo"],
    ["Congo-Brazzaville", "Congo"],
    ["Congo Brazzaville", "Congo"],
    ["Sao Tome and Principe", "Sao Tome and Principe"],
    ["São Tomé and Príncipe", "Sao Tome and Principe"],
    ["St Kitts and Nevis", "Saint Kitts and Nevis"],
    ["St. Kitts and Nevis", "Saint Kitts and Nevis"],
    ["Saint Kitts", "Saint Kitts and Nevis"],
    ["St Lucia", "Saint Lucia"],
    ["St. Lucia", "Saint Lucia"],
    ["St Vincent and the Grenadines", "Saint Vincent and the Grenadines"],
    ["St. Vincent and the Grenadines", "Saint Vincent and the Grenadines"],
    ["East Asia and Pacific", "East Asia & Pacific"],
    ["East Asia & Pacific", "East Asia & Pacific"],
    ["Antartica", "Antarctica"],
    ["Antarctica", "Antarctica"],
    ["South East Asia", "Southeast Asia"],
    ["South-East Asia", "Southeast Asia"],
    ["Southeast Asia", "Southeast Asia"]
  ].forEach(function (pair) {
    addAlias(pair[0], pair[1]);
  });

  function emptyResult() {
    return { label: null, key: "", known: false, kind: "empty" };
  }

  function canonicalize(value) {
    try {
      if (value == null) return emptyResult();
      var raw = String(value).trim();
      if (!raw) return emptyResult();
      var key = normalizeKey(raw);
      if (!key) return emptyResult();
      if (aliasToLabel[key]) {
        var aliased = aliasToLabel[key];
        var aliasKey = normalizeKey(aliased);
        return {
          label: aliased,
          key: aliasKey,
          known: true,
          kind: kindByKey[aliasKey] || "country"
        };
      }
      var tight = key.replace(/ /g, "");
      if (tight !== key && aliasToLabel[tight] && !byKey[key]) {
        var tightLabel = aliasToLabel[tight];
        var tightKey = normalizeKey(tightLabel);
        return {
          label: tightLabel,
          key: tightKey,
          known: true,
          kind: kindByKey[tightKey] || "country"
        };
      }
      if (byKey[key]) {
        return {
          label: byKey[key],
          key: key,
          known: true,
          kind: kindByKey[key]
        };
      }
      return { label: raw, key: key, known: false, kind: "unlisted" };
    } catch (err) {
      return emptyResult();
    }
  }

  function listChoices() {
    var regions = REGIONS.map(function (label) {
      return { label: label, kind: "region" };
    });
    var countries = COUNTRIES.map(function (label) {
      return { label: label, kind: "country" };
    }).sort(function (a, b) {
      return a.label.localeCompare(b.label);
    });
    return regions.concat(countries);
  }

  function searchChoices(query) {
    var choices = listChoices();
    var q = normalizeKey(query);
    if (!q) return choices;
    return choices.filter(function (choice) {
      var labelKey = normalizeKey(choice.label);
      if (labelKey.indexOf(q) !== -1) return true;
      var aliases = aliasesByLabel[choice.label] || [];
      for (var i = 0; i < aliases.length; i++) {
        if (aliases[i] === q) return true;
        if (q.length >= 3 && aliases[i].indexOf(q) !== -1) return true;
      }
      return false;
    });
  }

  return {
    REGIONS: REGIONS.slice(),
    COUNTRIES: COUNTRIES.slice(),
    normalizeKey: normalizeKey,
    canonicalize: canonicalize,
    listChoices: listChoices,
    searchChoices: searchChoices
  };
});
