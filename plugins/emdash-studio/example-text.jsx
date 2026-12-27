import * as React from "react";
import { wouldReplace } from "./form.mjs";
import { Confirm } from "./studio-ui.jsx";

// Put an example where someone types, on any screen. A tool's page and the Playground edit the same text,
// so replacing what someone wrote on either one asks first. Swapping one example for another loses nothing.
export function useExampleText({ raw, schema, examples, load }) {
	const [asking, setAsking] = React.useState(null);
	return {
		use(example) {
			if (examples.every(({ input }) => wouldReplace(raw, input, schema))) setAsking(example);
			else load(example);
		},
		question: asking && (
			<Confirm
				title="Replace your text?"
				label="Replace"
				onCancel={() => setAsking(null)}
				onConfirm={() => {
					setAsking(null);
					load(asking);
				}}
			>
				The example takes the place of what you’ve typed here.
			</Confirm>
		),
	};
}
