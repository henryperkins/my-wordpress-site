// Whether anything may go out while Model Studio checks who's signed in. Whatever is decided during a check
// waits for the newest one. If that one fails, or finds someone else, everything decided before it is canceled
// for good: getting back in later never sends it. Requests that already left aren't touched.
export function accessHold() {
	let open = true;
	let newest = null;
	let era = 0;
	let waiting = [];
	function wake() {
		const all = waiting;
		waiting = [];
		for (const resume of all) resume();
	}
	function cancel() {
		era++;
		wake();
	}
	function set(value) {
		open = value;
		newest = null;
		cancel();
	}
	return {
		cancel,
		// Nothing goes out until a later check succeeds.
		close: () => set(false),
		// Model Studio starts again, with nothing left over from before.
		reset: () => set(true),
		// Call the result with whether it's still the same person. It returns false, and changes nothing, once
		// a newer check has started.
		check() {
			const mine = (newest = {});
			return (same) => {
				if (mine !== newest) return false;
				if (same) {
					open = true;
					newest = null;
					wake();
				} else set(false);
				return true;
			};
		},
		// Something that takes several requests notes this first, and passes it with each of them.
		mark: () => era,
		async passed(since = era) {
			while (since === era && open && newest) await new Promise((resume) => waiting.push(resume));
			if (since !== era || !open)
				throw Object.assign(new Error("Your access couldn’t be checked, so nothing was sent. Try again."), {
					code: "ACCESS_UNCHECKED",
				});
		},
	};
}
