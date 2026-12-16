const fs = require("node:fs");
const path = require("node:path");

function parseVersion(version) {
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){0,3}$/.test(version)) {
    throw new Error(`Invalid manifest version '${version}': use one to four numeric components, for example 1.22.99.`);
  }
  const parts = version.split(".").map(Number);
  if (parts.some(part => part > 65535) || parts.every(part => part === 0)) {
    throw new Error(`Invalid manifest version '${version}': components must be 0–65535 and not all zero.`);
  }
  return parts;
}

function compareVersions(left, right) {
  const a = parseVersion(left), b = parseVersion(right);
  for (let i = 0; i < 4; i++) {
    const difference = (a[i] || 0) - (b[i] || 0);
    if (difference) return difference;
  }
  return 0;
}

function nextVersion(current) {
  const parts = parseVersion(current);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts[i] < 65535) {
      parts[i]++;
      return parts.join(".");
    }
    parts[i] = 0;
  }
  throw new Error("No higher manifest version is available.");
}

function resolveVersion(currentVersions, tags, requested = "") {
  currentVersions.forEach(parseVersion);
  const releasedVersions = tags.filter(tag => /^v\d+(\.\d+){0,3}$/.test(tag)).map(tag => tag.slice(1));
  const highest = [...currentVersions, ...releasedVersions]
    .sort(compareVersions).pop();
  const version = requested.trim().replace(/^v/, "") || nextVersion(highest);
  parseVersion(version);
  if (currentVersions.some(current => compareVersions(version, current) < 0)) {
    throw new Error("Release version must not be lower than either branch's manifest version.");
  }
  if (releasedVersions.some(released => compareVersions(version, released) <= 0) ||
      tags.includes(`mv3-v${version}`)) {
    throw new Error(`Version ${version} has already been released or is older than an existing release.`);
  }
  return version;
}

function prepare(mv2, mv3, requested, tags) {
  const files = [mv2, mv3].map(directory => path.join(directory, "manifest.json"));
  const sources = files.map(file => fs.readFileSync(file, "utf8"));
  const manifests = sources.map(source => JSON.parse(source));
  if (manifests[0].manifest_version !== 2 || manifests[1].manifest_version !== 3) {
    throw new Error("Expected the master checkout to be MV2 and mv3-port to be MV3.");
  }
  const version = resolveVersion(manifests.map(manifest => manifest.version), tags, requested);
  files.forEach((file, index) => {
    if (manifests[index].version !== version) {
      fs.writeFileSync(file, sources[index].replace(/("version"\s*:\s*")[^"]+("\s*[,}])/, (_, prefix, suffix) => prefix + version + suffix));
    }
  });
  return version;
}

if (require.main === module) {
  const [mv2, mv3, tagFile] = process.argv.slice(2);
  const version = prepare(mv2, mv3, process.env.RELEASE_VERSION || "", fs.readFileSync(tagFile, "utf8").split(/\r?\n/));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
  console.log(`Release version: ${version}`);
}

module.exports = { parseVersion, compareVersions, nextVersion, resolveVersion, prepare };
