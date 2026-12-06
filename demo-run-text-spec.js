/**
 * Minimal Node runner for the browser-oriented text spec.
 *
 * The canonical test suite (tests/) requires a browser via puppeteer, which is
 * unavailable in this environment. The text spec itself is pure logic and only
 * touches ROT.Text, so it can run under Node against the compiled `lib` by
 * providing the same globals the browser build would expose.
 *
 * Usage: node demo-run-text-spec.js
 */

global.ROT = require("./lib/index.js");

const Jasmine = require("jasmine-core/lib/jasmine-core/jasmine.js");
const jasmine = Jasmine.core(Jasmine).getEnv();
global.jasmine = jasmine;
for (let name of ["describe", "xdescribe", "it", "xit", "beforeEach", "afterEach", "expect", "pending", "fail", "spyOn"]) {
	global[name] = jasmine[name];
}

require("./tests/spec/text.js");

let failures = 0;
let passes = 0;

jasmine.addReporter({
	jasmineStarted() {},
	specDone(result) {
		if (result.status === "passed") {
			passes++;
			process.stdout.write(".");
		} else {
			failures++;
			console.log("\nFAIL: " + result.fullName);
			for (let ex of result.failedExpectations) {
				console.log("  " + ex.message);
			}
		}
	},
	jasmineDone() {
		console.log(`\n${passes} passing, ${failures} failing`);
		process.exit(failures === 0 ? 0 : 1);
	}
});

jasmine.execute();

/* safety net in case jasmineDone never fires */
setTimeout(() => { console.log("\ntimed out"); process.exit(2); }, 10000);
