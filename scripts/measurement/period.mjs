import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const periods = {
	baseline: ["2027-01-04", "2027-01-17"],
	alex: ["2027-01-19", "2027-02-01"],
	home: ["2027-02-02", "2027-02-15"],
};

// Generate both SELECTs together, without connecting to D1 or starting collection.
// Dates are inclusive Chicago reporting days. Only canonical calendar dates are accepted.
export function reportFor(start, end) {
	if (end === undefined && Object.hasOwn(periods, start)) [start, end] = periods[start];
	const valid = day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
		&& Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
	if (!valid(start) || !valid(end) || start > end) {
		throw new Error("Choose baseline, alex or home, or supply two ordered YYYY-MM-DD dates.");
	}
	const source = readFileSync(new URL("report.sql", import.meta.url), "utf8");
	const pattern = /VALUES \('2027-01-04', '2027-01-17'\)/g;
	if (source.match(pattern)?.length !== 2) throw new Error("Expected two matching report periods");
	return source.replace(pattern, `VALUES ('${start}', '${end}')`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	process.stdout.write(reportFor(...process.argv.slice(2)));
}
