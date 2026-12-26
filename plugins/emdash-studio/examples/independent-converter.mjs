// Offline contract fixture only. No DOM, networking or embedded-resource processing.
export function independentConverter() {
	/** @type {Array<Pick<Parameters<import("emdash-studio/sdk").StudioConverter["convert"]>[0], "html" | "selector" | "format">>} */
	const calls = [];
	/** @type {import("emdash-studio/sdk").StudioConverter} */
	const converter = {
		id: "fixture-converter",
		name: "Offline HTML fixture",
		configRevision: "v1",
		processingNotice: "Simulation only. No document leaves the test host.",
		transport: "memory",
		destinationId: "fixture",
		adapterVersion: "1",
		effectiveOptions: { images: false },
		async convert({ html, selector, format }) {
			calls.push({ html, selector, format });
			return { format, content: "Noon", tokens: 0 };
		},
	};
	return { converter, calls };
}
