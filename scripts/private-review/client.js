// This file belongs only to the private Worker. No vendor code, external contact or recording.
const form = document.querySelector("[data-enquiry] form");
if (form) {
	const retry = form.querySelector("[name=review_failure]");
	// The normal form listener snapshots FormData synchronously. Simulate a single failure.
	form.addEventListener("submit", () => {
		if (retry.checked && !form.querySelector("[aria-invalid=true]")) retry.checked = false;
	});
}

const alex = document.querySelector("#talk-with-alex");
if (alex) {
	const output = alex.querySelector("[data-alex-action]");
	const start = alex.querySelector("[data-alex-start]");
	const label = start.querySelector(".lf-btn__label");
	const choice = (caption, next) => {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "lf-btn lf-btn--outline review-button";
		button.textContent = caption;
		button.addEventListener("click", next);
		return button;
	};
	const say = (text, ...actions) => {
		const words = document.createElement("p");
		words.textContent = text;
		words.tabIndex = -1;
		words.className = "lfw-p";
		output.replaceChildren(words, ...actions);
		output.hidden = false;
		label.textContent = "End test";
		requestAnimationFrame(() => words.focus({ preventScroll: true }));
	};
	const end = () => {
		output.replaceChildren();
		output.hidden = true;
		label.textContent = "Talk with Alex";
		start.focus();
	};
	const confirm = (slot) =>
		say(
			"Simulated booking confirmed for " + slot + " Central. No appointment or calendar invitation was created.",
			choice("Finish", end),
		);
	const select = (slot) =>
		say(
			"Would you like to try booking a 30-minute consultation for " + slot + " Central?",
			choice("Confirm test booking", () => confirm(slot)),
			choice("Choose another time", times),
		);
	const times = () =>
		say(
			"Here are two example times for your first free consultation with Henry.",
			choice("10 am Central", () => select("10 am")),
			choice("2 pm Central", () => select("2 pm")),
		);
	const begin = () =>
		say(
			"Hi, I’m Alex. Would you like to try arranging a consultation or ask about hosting?",
			choice("Try a consultation", times),
			choice("Ask about hosting", () => {
				const link = document.createElement("a");
				link.href = "/hosting#apps";
				link.textContent = "Explore app hosting";
				say(
					"We host WordPress sites, WooCommerce stores and apps. We can discuss your current setup before a move.",
					link,
				);
			}),
		);
	start.addEventListener("click", () => (output.childElementCount ? end() : begin()));
	for (const link of document.querySelectorAll("[data-alex-trigger]")) link.addEventListener("click", begin);
}
