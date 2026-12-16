const cases = [];
const test = (name, run) => cases.push({ name, run });
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function popup(fetch, initialSelection = null) {
  const elements = {};
  const messages = [];
  const storage = [];
  const context = vm.createContext({
    console: { info() {}, error() {} },
    fetch: async (url, options) => url.endsWith('/save-locations')
      ? { ok: true, async text() { return JSON.stringify({ folders: [
        { projectId: "project-a", name: "Smith - Chicago", displayName: "Smith - Chicago - Job A" },
        { projectId: "project-b", name: "Smith - Chicago", displayName: "Smith - Chicago - Job B" },
      ] }); } }
      : fetch(url, options),
    Option: function(label, value) { this.label = label; this.textContent = label; this.value = value; this.dataset = {}; },
    document: { getElementById(id) {
      return elements[id] ||= { value: "", disabled: false, hidden: false, options: [],
        get selectedOptions() { return this.options.filter(option => option.value === this.value); },
        addEventListener() {}, focus() {},
        replaceChildren(...options) { this.options = options; this.value = options[0]?.value || ""; },
        add(option) { this.options.push(option); },
      };
    } },
    window: { close() {} },
    browser: { storage: { local: {
      async set(value) { storage.push(value); }, async remove() {},
    } }, runtime: { async sendMessage(message) { messages.push(message); return { started: true }; } } },
  });
  let source = fs.readFileSync(path.join(__dirname, "../src/ui/bg/ui-nb-clipper-popup.js"), "utf8");
  source = source.replace(/^import .*virtual:normandy-env.*;\r?\n/m, "").replace(/^initialize\(\);/m, "");
  vm.runInContext('"use strict";\n' + source + `
    globalThis.api = { loadItems, clientChanged, savePage, itemChanged, showSaveForm,
      configure(selection) {
        apiUrl = "https://backend.test/api";
        auth = { token: "token" };
        savedSelection = selection;
      }
    };`, context);
  context.api.configure(initialSelection);
  await context.api.showSaveForm();
  return { api: context.api, elements, messages, storage };
}
const response = (items) => ({ ok: true, async text() { return JSON.stringify({ items }); } });

test("loads worksheet items for the selected job and includes its project ID when saving", async () => {
  const calls = [];
  const app = await popup(async (url, options) => { calls.push({ url, options }); return response([{ subFolderName: "Sink" }]); });
  app.elements.clientSelect.value = "project-a";
  await app.api.loadItems("project-a");
  assert.match(calls[0].url, /subfolders\?projectId=project-a&folderName=Smith%20-%20Chicago$/);
  assert.equal(calls[0].options.headers.Authorization, "Bearer token");
  assert.equal(app.elements.itemSelect.options[1].value, "Sink");
  app.elements.itemSelect.value = "Sink";
  await app.api.savePage({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(app.messages[0].selection)), {
    projectId: "project-a", folderName: "Smith - Chicago", subFolderName: "Sink",
  });
});

test("a late response for a previous job cannot replace the current job's items", async () => {
  let finishFirst;
  const app = await popup((url) => url.includes("project-a")
    ? new Promise(resolve => { finishFirst = resolve; })
    : Promise.resolve(response([{ subFolderName: "Faucet" }])));
  app.elements.clientSelect.value = "project-a";
  const first = app.api.loadItems("project-a");
  app.elements.clientSelect.value = "project-b";
  await app.api.clientChanged();
  finishFirst(response([{ subFolderName: "Sink" }]));
  await first;
  assert.equal(app.elements.itemSelect.options[1].value, "Faucet");
  assert.equal(app.elements.saveButton.disabled, true);
});

test("an empty worksheet explains the empty list and retains custom item entry", async () => {
  const app = await popup(async () => response([]));
  app.elements.clientSelect.value = "project-a";
  await app.api.loadItems("project-a");
  assert.match(app.elements.status.textContent, /No saved allowance worksheet items/);
  assert.equal(app.elements.saveButton.disabled, true);
  assert.equal(app.elements.itemSelect.options[1].value, "__other__");
});

test("a failed item request keeps saving disabled", async () => {
  const app = await popup(async () => { throw new Error("Connection failed"); });
  app.elements.clientSelect.value = "project-a";
  await app.api.loadItems("project-a");
  assert.equal(app.elements.itemSelect.disabled, true);
  assert.equal(app.elements.saveButton.disabled, true);
  assert.equal(app.elements.status.textContent, "Connection failed");
});

test("loads real client options and restores a saved project without injecting popup state", async () => {
  const app = await popup(async () => response([{ subFolderName: "Sink" }]), {
    projectId: "project-a", folderName: "Smith - Chicago", subFolderName: "Sink",
  });
  assert.equal(app.elements.clientSelect.value, "project-a");
  assert.equal(app.elements.itemSelect.value, "Sink");
  assert.equal(app.elements.saveButton.disabled, false);
});

test("restores and saves both custom room and item fields", async () => {
  const app = await popup(async () => response([]), {
    projectId: "project-a", folderName: "Smith - Chicago", subFolderName: "Bathroom - Sink",
    customRoom: "Bathroom", customItem: "Sink",
  });
  assert.equal(app.elements.customRoomInput.value, "Bathroom");
  assert.equal(app.elements.customItemInput.value, "Sink");
  await app.api.savePage({ preventDefault() {} });
  assert.equal(app.messages[0].selection.projectId, "project-a");
  assert.equal(app.messages[0].selection.subFolderName, "Bathroom - Sink");
});

(async () => {
  for (const { name, run } of cases) {
    await run();
    console.log(`PASS ${name}`);
  }
  console.log(`${cases.length} popup tests passed.`);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
