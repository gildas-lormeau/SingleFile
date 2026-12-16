const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

(async () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/core/bg/downloads.js"), "utf8");
  const calls = source.match(/await saveWithNormandyBackend\([^\n]+\);/g);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.match(call, /message\.nbClipperProjectId, tab\.id\);$/);
  }
  const start = source.indexOf("async function saveWithNormandyBackend(");
  const end = source.indexOf("function addOriginalUrlLink(", start);
  let capturedTab;
  let uploaded;
  const context = vm.createContext({
    AbortController, Blob, FormData,
    business: { getTaskInfo() { return {}; }, setCancelCallback() {} },
    captureFullPagePng: async tabId => { capturedTab = tabId; return new Blob(["png"], { type: "image/png" }); },
    browser: { storage: { local: { async get() { return { nbClipperAuth: { token: "test" } }; } } } },
    fetch: async (url, options) => {
      uploaded = options.body;
      return { ok: true, async text() { return "{}"; } };
    },
  });
  vm.runInContext(source.slice(start, end) + "\nglobalThis.save = saveWithNormandyBackend;", context);
  await context.save("task", "page.html", new Blob(["html"]), "https://example.test",
    "https://backend.test", "Smith - Chicago", "Sink", "project-a", 42);
  assert.equal(capturedTab, 42);
  assert.equal(uploaded.get("projectId"), "project-a");
  assert.equal(uploaded.get("screenshot").name, "page.png");
  console.log("PASS Clipper upload preserves project ID and screenshot tab ID");
})().catch(error => { console.error(error); process.exitCode = 1; });
