// An auto-settings rule prefixed with "regexp:" is typed by hand and stored without being checked.
// getRule in src/core/bg/config.js is called for every save, menu refresh and auto-save test, so a
// pattern that cannot be compiled (e.g. the wildcard "regexp:*.example.com") must not make it reject
// for all the pages, and the prefix is recognized whatever its case.

import test from "node:test";
import assert from "node:assert/strict";

const stored = { rules: [] };
const storage = {
	async get(keys) {
		return keys ? Object.fromEntries([].concat(keys).map(key => [key, stored[key]])) : { ...stored };
	},
	async set(values) {
		Object.assign(stored, values);
	},
	async remove(keys) {
		[].concat(keys).forEach(key => delete stored[key]);
	}
};
globalThis.browser = {
	storage: { local: storage },
	tabs: { async query() { return []; } }
};

const config = await import("../src/core/bg/config.js");
await config.getProfiles();

const PAGE_URL = "https://www.example.com/page";

const cases = [
	{ name: "an invalid pattern does not match", urls: ["regexp:*.example.com"], expected: undefined },
	{ name: "an invalid pattern does not hide a valid one", urls: ["regexp:*.example.com/page", "regexp:example"], expected: "regexp:example" },
	{ name: "an invalid pattern does not hide a URL rule", urls: ["regexp:(example", "example.com"], expected: "example.com" },
	{ name: "an invalid pattern does not hide the wildcard rule", urls: ["regexp:[", "*"], expected: "*" },
	{ name: "a prefix in another case is not a rule for all the pages", urls: ["Regexp:other\\.org"], expected: undefined },
	{ name: "a prefix in another case still matches its pattern", urls: ["RegExp:example\\.com"], expected: "RegExp:example\\.com" },
	{ name: "the longest matching pattern is chosen", urls: ["regexp:example", "regexp:.*example", "example.com/page/long"], expected: "regexp:.*example" }
];

for (const { name, urls, expected } of cases) {
	test(name, async () => {
		stored.rules = urls.map(url => ({ url, profile: "-", autoSaveProfile: "-" }));
		const rule = await config.getRule(PAGE_URL);
		assert.equal(rule && rule.url, expected);
	});
}

test("the options of a page are returned when a rule is invalid", async () => {
	stored.rules = [{ url: "regexp:*.example.com", profile: config.DISABLED_PROFILE_NAME, autoSaveProfile: config.DISABLED_PROFILE_NAME }];
	const options = await config.getOptions("https://unrelated.org/");
	assert.equal(options.profileName, config.DEFAULT_PROFILE_NAME);
});
