import * as React from "react";
import { createRoot } from "react-dom/client";
import { pages } from "emdash-studio/platform/admin";
import { pages as briefs } from "@example/briefs/admin";
const example = location.pathname === "/briefs";
const Page = example ? briefs["/briefs"] : pages["/studio"];
if (example) document.body.classList.add("consumer");
const root = document.querySelector("main");
// Preview-only affordance. The Worker enforces the POST allowlist.
if (document.body.hasAttribute("data-trial-visitor")) {
	const locked = new Set([
		"Test the connection",
		"Test again",
		"Turn on",
		"Turn off",
		"Turn on runs that don’t ask",
		"Turn off runs that don’t ask",
		"Turn on for this site",
		"Set up shared AI",
		"Run my own test",
		"Choose another model",
		"Get the test ready",
		"Disconnect",
		"Connect and find models",
		"Find models",
		"Find models again",
		"Disable SDK services",
	]);
	const observer = new MutationObserver(() => {
		for (const button of root.querySelectorAll("button:not(:disabled)")) {
			if (locked.has(button.textContent.trim())) {
				button.disabled = true;
				button.title = "Only the operator can change connections on the test site.";
			}
		}
	});
	observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
}
createRoot(root).render(<Page />);
