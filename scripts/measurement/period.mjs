import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Generate both SELECTs together, without connecting to D1 or starting collection.
// Default to all retained totals. Optional dates are inclusive Chicago reporting days.
export function reportFor(...dates) {
	const source = readFileSync(new URL("report.sql", import.meta.url), "utf8");
	if (!dates.length) return source;
	const [start, end] = dates;
	const valid = day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
		&& Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
	if (dates.length !== 2 || !valid(start) || !valid(end) || start > end) {
		throw new Error("Supply two ordered YYYY-MM-DD dates or omit both for all retained totals.");
	}
	const marker = "/* date filter */";
	if (source.split(marker).length !== 3) throw new Error("Expected a date filter in each report query.");
	return source.replaceAll(marker, `AND day BETWEEN '${start}' AND '${end}'`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	process.stdout.write(reportFor(...process.argv.slice(2)));
}
