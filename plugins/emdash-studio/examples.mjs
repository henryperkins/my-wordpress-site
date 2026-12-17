import { resolveThemePolicy } from "./theme.mjs";

export const examples = {
	theme: {
		canvas: "#fff9ee",
		surface: "#ffffff",
		sunken: "#f5ebd8",
		border: "#dbc9ad",
		ink: "#34251f",
		muted: "#655249",
		link: "#884016",
		type: "editorial",
		typeScale: "regular",
		headingWeight: "refined",
		radius: "subtle",
		space: "generous",
	},
	themeAction: { action: "#e59a3c", actionInk: "#2a1d15" },
	themeNight: {
		nightCanvas: "#1e1612",
		nightSurface: "#2c211b",
		nightInk: "#f7efe4",
		nightLink: "#e6a76c",
	},
	metadata: {
		summary: "Learn how to test your contact form on a phone and check that enquiries and replies reach the right inbox.",
		keywords: "contact form, email delivery, mobile testing, website enquiries",
	},
	post: {
		title: "Check your contact form before a busy season",
		excerpt: "A short test on your phone can catch a missed enquiry before a customer does.",
		body: [
			"Start on the page a new customer would visit. Can you find the contact form without opening every link in the menu?",
			"## Send a test message",
			"1. Enter an email address you can check.",
			"2. Label the message as a test and send it.",
			"3. Look for a confirmation on the page.",
			"### Check both inboxes",
			"- Confirm the message reached the person who handles enquiries.",
			"- Reply and check that the answer arrives at the address you entered.",
		].join("\n"),
	},
	excerpt: {
		excerpt:
			"Your contact form says the message was sent, but did it actually reach your inbox? A quick test on your phone catches missed enquiries before a busy season.",
	},
	titles: {
		titles: [
			{ angle: "Direct", title: "Check your website contact form before busy season" },
			{ angle: "Question-led", title: "Are your contact form enquiries actually reaching your inbox?" },
			{ angle: "Benefit-focused", title: "Catch missed customer enquiries with a five-minute form check" },
		],
	},
};

export function themeExample(policy) {
	const resolved = resolveThemePolicy(policy);
	return {
		...examples.theme,
		...(resolved.allowActions ? examples.themeAction : {}),
		...(resolved.allowNight ? examples.themeNight : {}),
	};
}
