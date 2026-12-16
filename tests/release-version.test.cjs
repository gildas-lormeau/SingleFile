const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseVersion, compareVersions, nextVersion, resolveVersion, prepare } = require("../scripts/release-version.cjs");

assert.equal(nextVersion("1.22.98"), "1.22.99");
assert.equal(nextVersion("1.22.65535"), "1.23.0");
assert.equal(compareVersions("1.22.99", "1.22.99.0"), 0);
assert.equal(resolveVersion(["1.22.98", "1.22.99"], []), "1.22.100");
assert.equal(resolveVersion(["1.22.98", "1.22.98"], ["v1.22.100"]), "1.22.101");
assert.equal(resolveVersion(["1.22.98", "1.22.99"], [], "v1.22.99"), "1.22.99");
assert.throws(() => parseVersion("1.22.98+1.0"), /Invalid/);
assert.throws(() => parseVersion("1.2.65536"), /Invalid/);
assert.throws(() => parseVersion("0.0.0"), /Invalid/);
assert.throws(() => resolveVersion(["1.22.99"], [], "1.22.98"), /lower/);
assert.throws(() => resolveVersion(["1.22.99"], ["v1.22.99"], "1.22.99"), /already/);
assert.throws(() => resolveVersion(["1.22.99"], ["mv3-v1.22.100"], "1.22.100"), /already/);

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "nb-clipper-version-test-"));
try {
  const mv2 = path.join(temporary, "mv2"), mv3 = path.join(temporary, "mv3");
  fs.mkdirSync(mv2); fs.mkdirSync(mv3);
  const original = '{\n\t"version": "1.22.99",\n\t"manifest_version": 2\n}\n';
  fs.writeFileSync(path.join(mv2, "manifest.json"), original);
  fs.writeFileSync(path.join(mv3, "manifest.json"), original.replace('"1.22.99"', '"1.22.98"').replace(': 2', ': 3'));
  assert.equal(prepare(mv2, mv3, "1.22.99", []), "1.22.99");
  assert.equal(fs.readFileSync(path.join(mv2, "manifest.json"), "utf8"), original);
  assert.equal(JSON.parse(fs.readFileSync(path.join(mv3, "manifest.json"))).version, "1.22.99");
  console.log("Release version tests passed.");
} finally {
  fs.rmSync(temporary, { recursive: true });
}
