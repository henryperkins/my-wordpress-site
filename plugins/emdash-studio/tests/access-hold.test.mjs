import assert from "node:assert/strict";
import { test } from "node:test";
import { accessHold } from "../access-hold.mjs";

// Follow one action from the moment it's decided: still waiting, sent or canceled.
function decide(hold, since) {
	const action = { state: "waiting" };
	hold.passed(since).then(
		() => (action.state = "sent"),
		(error) => {
			assert.equal(error.code, "ACCESS_UNCHECKED");
			action.state = "canceled";
		},
	);
	return action;
}
const settled = () => new Promise((resume) => setImmediate(resume));

test("an action waits for the check, then goes out once or not at all", async () => {
	for (const [same, state] of [[true, "sent"], [false, "canceled"]]) {
		const hold = accessHold();
		const before = decide(hold);
		await settled();
		assert.equal(before.state, "sent");
		const settle = hold.check();
		const during = decide(hold);
		await settled();
		assert.equal(during.state, "waiting");
		assert.equal(settle(same), true);
		await settled();
		assert.equal(during.state, state);
	}
});

test("a failed check cancels what was waiting, whichever answer arrives last", async () => {
	// A is slow, B fails, and C lets the same person back in. A's answer can come at any point after that.
	for (const answer of ["before B", "before C", "after C", "never"]) {
		const hold = accessHold();
		const a = hold.check();
		const action = decide(hold);
		const b = hold.check();
		if (answer === "before B") assert.equal(a(true), false);
		await settled();
		assert.equal(action.state, "waiting", answer);
		b(false);
		await settled();
		// It's over at once, not when the older answer turns up.
		assert.equal(action.state, "canceled", answer);
		if (answer === "before C") assert.equal(a(true), false);
		const refused = decide(hold);
		const c = hold.check();
		const early = decide(hold);
		await settled();
		assert.deepEqual([refused.state, early.state], ["canceled", "canceled"], answer);
		c(true);
		if (answer === "after C") assert.equal(a(true), false);
		await settled();
		assert.equal(action.state, "canceled", answer);
		// Deciding again works.
		const fresh = decide(hold);
		await settled();
		assert.equal(fresh.state, "sent", answer);
	}
});

test("only the newest check decides", async () => {
	const hold = accessHold();
	const a = hold.check();
	const action = decide(hold);
	const b = hold.check();
	// An older check that fails says nothing about now.
	assert.equal(a(false), false);
	await settled();
	assert.equal(action.state, "waiting");
	assert.equal(b(true), true);
	await settled();
	assert.equal(action.state, "sent");
	// The same answer twice changes nothing.
	assert.equal(b(false), false);
	const next = decide(hold);
	await settled();
	assert.equal(next.state, "sent");
});

test("an action with several requests stops for good when a check fails between them", async () => {
	const hold = accessHold();
	const since = hold.mark();
	const first = decide(hold, since);
	await settled();
	assert.equal(first.state, "sent");
	hold.check()(false);
	hold.check()(true);
	const second = decide(hold, since);
	const fresh = decide(hold, hold.mark());
	await settled();
	assert.deepEqual([second.state, fresh.state], ["canceled", "sent"]);
	// A check that passes doesn't interrupt one.
	const steady = hold.mark();
	hold.check()(true);
	const third = decide(hold, steady);
	await settled();
	assert.equal(third.state, "sent");
});

test("leaving, losing access or another account cancels what was waiting", async () => {
	for (const [end, next] of [["close", "canceled"], ["reset", "sent"], ["cancel", "waiting"]]) {
		const hold = accessHold();
		const settle = hold.check();
		const action = decide(hold);
		hold[end]();
		const later = decide(hold);
		await settled();
		assert.deepEqual([action.state, later.state], ["canceled", next], end);
		assert.equal(settle(true), end === "cancel");
	}
});
