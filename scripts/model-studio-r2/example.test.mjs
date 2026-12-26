import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = createRequire(require.resolve("@astrojs/check"))("typescript");
const file = path.resolve("plugins/emdash-studio/examples/writing-tools/faq-check.mts");
const example = fs
	.readFileSync("docs/superpowers/specs/2026-12-26-model-studio-release-2-design.md", "utf8")
	.split("## 04 · ")[1]
	.split("```ts\n")[1]
	.split("```")[0]
	.replace(/^import .*\n/gm, "");
const declarations = `
import {z} from 'zod'
import {faq} from './studio.mjs'
type DeepReadonly<T> = T extends object ? { readonly [P in keyof T]: DeepReadonly<T[P]> } : T
type Link = {input: z.ZodObject, output: z.ZodObject}
type Ctx<I,S> = DeepReadonly<{input:I, steps:S}>
type Conditional<T> = {status:'skipped'}|{status:'done',value:T}
type Mapper<I,S,A extends Link>={map:(ctx:Ctx<I,S>)=>DeepReadonly<z.input<A['input']>>, fixture?:string}
interface Flow<I,O,S>{
 step<K extends string, A extends Link>(id:K, a:A, def: Mapper<I,S,A>): Flow<I,O,S & Record<K,z.output<A['output']>>>
 when<K extends string, A extends Link>(id:K, a:A, def: Mapper<I,S,A> & {if:(ctx:Ctx<I,S>)=>boolean}): Flow<I,O,S & Record<K,Conditional<z.output<A['output']>>>>
 finish(fn:(ctx:Ctx<I,S>)=>DeepReadonly<O>): O
}
declare function defineWorkflow<A extends Link>(d:A & {name:string,version:string,label:string,description:string}): Flow<z.output<A["input"]>,z.input<A["output"]>,{}>
declare const countWords: {input: z.ZodObject<{text:z.ZodString}>,output:z.ZodObject<{words:z.ZodNumber}>}
`;
const options = {
	strict: true,
	noEmit: true,
	skipLibCheck: true,
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.NodeNext,
	moduleResolution: ts.ModuleResolutionKind.NodeNext,
	types: [],
};
function results(src) {
	const host = ts.createCompilerHost(options);
	const old = host.getSourceFile;
	host.getSourceFile = (f, ...a) =>
		f === file ? ts.createSourceFile(f, src, ts.ScriptTarget.ES2022, true) : old(f, ...a);
	return ts.getPreEmitDiagnostics(ts.createProgram([file], options, host)).map((d) => d.code);
}
const cases = {
	accepted: declarations + example,
	mutable: declarations.replace("=>DeepReadonly<O>", "=>O") + example,
	mutate: declarations + example.replace(".value.items.map(", ".value.items.reverse().map("),
	forward: declarations + example.replace("steps.count.words >= 8", "steps.answers.words >= 8"),
	unchecked: declarations + example.replace('steps.draft.status === "skipped" ? "" :', ""),
	incompatible: declarations + example.replace("text: input.text", "text: 33"),
};
test("section 04 accepts the read-only FAQ result with immutable previous steps", () => {
	assert.deepEqual(results(cases.accepted), []);
	for (const [kind, code] of Object.entries({
		mutable: 2322,
		mutate: 2339,
		forward: 2339,
		unchecked: 2339,
		incompatible: 2322,
	})) {
		assert.ok(results(cases[kind]).includes(code), kind);
	}
});
