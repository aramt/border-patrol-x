const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");

test("the manifest points at files that exist and icons are PNGs", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  const files = [];
  for (const script of manifest.content_scripts) {
    files.push(...script.js);
    if (script.css) files.push(...script.css);
  }
  files.push(manifest.background.service_worker);
  files.push(manifest.action.default_popup);
  files.push(manifest.options_ui.page);
  Object.keys(manifest.icons).forEach((size) => files.push(manifest.icons[size]));
  files.forEach((file) => {
    assert.equal(fs.existsSync(path.join(root, file)), true, file);
  });
  Object.keys(manifest.icons).forEach((size) => {
    const bytes = fs.readFileSync(path.join(root, manifest.icons[size]));
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", size);
    assert.ok(bytes.length > 50);
  });
});
