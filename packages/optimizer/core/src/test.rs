#![allow(unused_must_use)]

use super::*;
use crate::transform::SegmentKind;
use serde_json::to_string_pretty;
use swc_atoms::Atom;

macro_rules! snapshot_res {
	($res: expr, $prefix: expr) => {
		match $res {
			Ok(v) => {
				let mut output: String = $prefix;

				for module in &v.modules {
					let is_entry = if module.is_entry { "(ENTRY POINT)" } else { "" };
					output += format!(
						"\n============================= {} {}==\n\n{}\n\n{:?}",
						module.path, is_entry, module.code, module.map
					)
					.as_str();
					if let Some(segment) = &module.segment {
						let segment = to_string_pretty(&segment).unwrap();
						output += &format!("\n/*\n{}\n*/", segment);
					}
				}
				output += format!(
					"\n== DIAGNOSTICS ==\n\n{}",
					to_string_pretty(&v.diagnostics).unwrap()
				)
				.as_str();
				insta::assert_snapshot!(output);
			}
			Err(err) => {
				insta::assert_snapshot!(err);
			}
		}
	};
}

macro_rules! test_input {
	($input: expr) => {{
		let input = $input;
		let code = input.code.to_string();
		let snapshot = input.snapshot;
		let res = test_input_fn(input);
		if snapshot {
			snapshot_res!(&res, format!("==INPUT==\n\n{}", code.to_string()));
		}
		res
	}};
}

fn test_input_fn(input: TestInput) -> Result<TransformOutput, anyhow::Error> {
	let strip_exports: Option<Vec<Atom>> = input
		.strip_exports
		.map(|v| v.into_iter().map(|s| Atom::from(s)).collect());
	let reg_ctx_name: Option<Vec<Atom>> = input
		.reg_ctx_name
		.map(|v| v.into_iter().map(|s| Atom::from(s)).collect());
	let strip_ctx_name: Option<Vec<Atom>> = input
		.strip_ctx_name
		.map(|v| v.into_iter().map(|s| Atom::from(s)).collect());

	transform_modules(TransformModulesOptions {
		src_dir: input.src_dir,
		root_dir: input.root_dir,
		input: vec![TransformModuleInput {
			code: input.code.clone(),
			path: input.filename,
			dev_path: input.dev_path,
		}],
		source_maps: true,
		minify: input.minify,
		transpile_ts: input.transpile_ts,
		transpile_jsx: input.transpile_jsx,
		preserve_filenames: input.preserve_filenames,
		explicit_extensions: input.explicit_extensions,
		entry_strategy: input.entry_strategy,
		mode: input.mode,
		scope: input.scope,
		core_module: input.core_module,
		strip_exports,
		strip_ctx_name,
		reg_ctx_name,
		strip_event_handlers: input.strip_event_handlers,
		is_server: input.is_server,
		// filler to maintain line offsets
	})
}

#[test]
fn qrl_declared_before_the_statement_creating_it() {
	let code = r#"
import { $ } from '@qwik.dev/core';
export const before = 1;
export const first = $(() => before);
export const between = 2;
export const second = $(() => $(() => between));
"#;
	for entry_strategy in [
		EntryStrategy::Segment,
		EntryStrategy::Inline,
		EntryStrategy::Hoist,
	] {
		let output = test_input_fn(TestInput {
			code: code.to_string(),
			entry_strategy,
			snapshot: false,
			..TestInput::default()
		})
		.unwrap();
		let parent = &output
			.modules
			.iter()
			.find(|module| module.segment.is_none())
			.unwrap()
			.code;
		let at = |needle: &str| {
			parent
				.find(needle)
				.unwrap_or_else(|| panic!("{entry_strategy:?}: no `{needle}` in\n{parent}"))
		};
		let order = [
			at("before = 1"),
			at("const q_first"),
			at("const first ="),
			at("between = 2"),
			at("const q_second"),
			at("const second ="),
		];
		assert!(order.is_sorted(), "{entry_strategy:?}:\n{parent}");
		for module in &output.modules {
			for line in module.code.lines() {
				assert!(
					!line.starts_with("/*#__PURE__*/ qrl("),
					"{entry_strategy:?}:\n{}",
					module.code
				);
			}
		}
		let declarations = output
			.modules
			.iter()
			.map(|module| module.code.matches("const q_second_1_").count())
			.sum::<usize>();
		assert_eq!(
			declarations, 1,
			"{entry_strategy:?}: the nested qrl is declared once"
		);
	}
}

fn parent_code(code: &str, entry_strategy: EntryStrategy) -> String {
	let output = test_input_fn(TestInput {
		code: code.to_string(),
		entry_strategy,
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	output
		.modules
		.into_iter()
		.find(|module| module.segment.is_none())
		.unwrap()
		.code
}

#[test]
fn preserves_indexed_reads_before_mutating_the_index() {
	test_input!(TestInput {
		code: r#"
export function makeReader(values) {
  let index = 0;
  return (_) => {
    const value = values[index];
    index++;
    return value;
  };
}
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn preserves_captured_reads_before_mutating_the_binding() {
	test_input!(TestInput {
		code: r#"
export function makeReader() {
  let index = 0;
  return (_) => {
    const value = index;
    index++;
    return value;
  };
}
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn removes_inlined_declarators_from_mixed_const_statements() {
	test_input!(TestInput {
		code: r#"
export function makeReader(values) {
  let index = 0;
  return (_) => {
    const label = 42, value = values[index];
    index++;
    return label + value;
  };
}
"#
		.to_string(),
		minify: MinifyMode::None,
		..TestInput::default()
	});
}

#[test]
fn qrl_used_through_a_function_comes_before_code_calling_it() {
	let code = r#"
import { $ } from '@qwik.dev/core';
export const handler = make();
function make() { return $(() => 1); }
"#;
	for entry_strategy in [
		EntryStrategy::Segment,
		EntryStrategy::Inline,
		EntryStrategy::Hoist,
	] {
		let parent = parent_code(code, entry_strategy);
		let declaration = parent.find("const q_").unwrap();
		assert!(
			declaration < parent.find("handler = make()").unwrap(),
			"{entry_strategy:?}:\n{parent}"
		);
	}
}

#[test]
fn unused_qrl_is_created_after_the_rest_of_the_module() {
	let parent = parent_code(
		r#"
import { $, component$ } from '@qwik.dev/core';
const greet = $(() => console.log('hi'));
export const Greeter = component$(() => {
	greet();
	return <p>hi</p>;
});
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.rfind("qrl(").unwrap() > parent.find("export const Greeter").unwrap(),
		"{parent}"
	);
}

#[test]
fn user_variables_named_like_qrls_keep_their_order() {
	let parent = parent_code(
		r#"
import { $ } from '@qwik.dev/core';
const q_log = console.log('first');
console.log('second');
export const x = q_log;
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("'first'").unwrap() < parent.find("'second'").unwrap(),
		"{parent}"
	);
}

#[test]
fn qrl_of_an_exported_function_stays_before_code_that_may_call_it() {
	let parent = parent_code(
		r#"
import { $ } from '@qwik.dev/core';
import { run } from './b';
run();
export function make() { return $(() => 1); }
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("const q_").unwrap() < parent.find("run();").unwrap(),
		"{parent}"
	);
}

#[test]
fn qrl_of_an_anonymous_default_function_stays_before_code_that_may_call_it() {
	let parent = parent_code(
		r#"
import { $ } from '@qwik.dev/core';
import { run } from './b';
run();
export default function () { return $(() => 1); }
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("const q_").unwrap() < parent.find("run();").unwrap(),
		"{parent}"
	);
}

#[test]
fn invoked_qrl_statement_keeps_its_place() {
	let parent = parent_code(
		r#"
import { $, qrl } from '@qwik.dev/core';
qrl(() => import('./a'), 'a').resolve();
console.log('after');
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find(".resolve()").unwrap() < parent.find("'after'").unwrap(),
		"{parent}"
	);
}

#[test]
fn qrl_statement_with_side_effects_in_its_arguments_keeps_its_place() {
	let parent = parent_code(
		r#"
import { $, qrl } from '@qwik.dev/core';
import { load } from './load';
qrl(load(), 'a');
console.log('after');
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("load()").unwrap() < parent.find("'after'").unwrap(),
		"{parent}"
	);
}

#[test]
fn unused_qrl_statement_with_pure_arguments_moves_to_the_end() {
	let parent = parent_code(
		r#"
import { $, qrl } from '@qwik.dev/core';
(qrl)(() => import('./unused'), 'unused', { file: 'a.tsx', lo: 1, list: [1, 'x'] });
console.log('after');
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("./unused").unwrap() > parent.find("'after'").unwrap(),
		"{parent}"
	);
}

#[test]
fn qrl_declaration_that_runs_code_keeps_its_place() {
	let parent = parent_code(
		r#"
import { $, qrl } from '@qwik.dev/core';
import { load } from './load';
const a = qrl(load(), 'a');
const b = qrl(() => import('./b'), 'b').resolve();
console.log('after');
export const x = [a, b];
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	let after = parent.find("'after'").unwrap();
	assert!(parent.find("load()").unwrap() < after, "{parent}");
	assert!(parent.find(".resolve()").unwrap() < after, "{parent}");
}

#[test]
fn user_qrl_function_from_another_module_keeps_its_order() {
	let parent = parent_code(
		r#"
import { $ } from '@qwik.dev/core';
import { qrl } from './mine';
const q_a = qrl(console.log('first'));
console.log('second');
export const x = q_a;
export const y = $(() => 1);
"#,
		EntryStrategy::Segment,
	);
	assert!(
		parent.find("'first'").unwrap() < parent.find("'second'").unwrap(),
		"{parent}"
	);
}

#[test]
fn migrated_qrl_pure() {
	let code = include_str!("fixtures/migrated-qrl-pure.js").to_string();
	for minify in [MinifyMode::None, MinifyMode::Simplify] {
		let output = test_input_fn(TestInput {
			code: code.clone(),
			filename: "node_modules/library/index.qwik.mjs".into(),
			entry_strategy: EntryStrategy::Smart,
			mode: EmitMode::Prod,
			minify,
			is_server: Some(false),
			..TestInput::default()
		})
		.unwrap();
		let parent = output
			.modules
			.iter()
			.find(|module| module.segment.is_none())
			.unwrap();
		let calls: Vec<_> = parent
			.code
			.lines()
			.filter(|line| line.contains("qrl("))
			.collect();
		assert!(!calls.is_empty());
		for call in calls {
			assert!(call.contains("/*#__PURE__*/"), "{call}");
		}
		assert!(parent.code.contains("KEEP_SIDE_EFFECT"));
		let render = output
			.modules
			.iter()
			.find(|module| {
				module
					.segment
					.as_ref()
					.is_some_and(|segment| segment.display_name.ends_with("_App_component"))
			})
			.unwrap();
		assert!(render.code.contains("useRead"));
		assert!(render.code.contains("q_s_CCC333ccc33"));
		if matches!(minify, MinifyMode::Simplify) {
			snapshot_res!(
				Ok::<_, anyhow::Error>(output),
				format!("==INPUT==\n\n{}", code)
			);
		}
	}
}

#[test]
fn smart_visible_task_heavy_library() {
	test_input!(TestInput {
		code: include_str!("fixtures/smart-visible-task-heavy-library.tsx").to_string(),
		entry_strategy: EntryStrategy::Smart,
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Prod,
		..TestInput::default()
	});
}

#[test]
fn smart_lifted_event_captures() {
	let code = include_str!("fixtures/smart-lifted-captures.tsx").to_string();
	let result = test_input_fn(TestInput {
		code: code.clone(),
		entry_strategy: EntryStrategy::Smart,
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Prod,
		..TestInput::default()
	});
	let output = result.as_ref().unwrap();
	let handlers: Vec<_> = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.filter(|segment| segment.ctx_kind == SegmentKind::EventHandler)
		.collect();
	assert_eq!(handlers.len(), 2);
	let lifted = handlers
		.iter()
		.find(|segment| {
			segment
				.param_names
				.as_ref()
				.is_some_and(|params| params.len() > 2)
		})
		.unwrap();
	assert!(!lifted.captures);
	let callback = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.find(|segment| segment.ctx_name == "$")
		.unwrap();
	let render = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.find(|segment| segment.ctx_name == "component$")
		.unwrap();
	assert_eq!(callback.entry.as_deref(), Some("test.tsx_entry_App"));
	assert_eq!(render.entry.as_deref(), Some("test.tsx_render_App"));
	assert!(handlers
		.iter()
		.all(|segment| segment.entry == callback.entry));
	let event = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.find(|segment| segment.ctx_name == "event$")
		.unwrap();
	assert_eq!(event.entry, callback.entry);
	snapshot_res!(&result, format!("==INPUT==\n\n{}", code));
}

#[test]
fn smart_render_alone() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$, useComputed$, useSignal, useStylesScoped$, useTask$ } from '@qwik.dev/core';
export const App = component$(() => {
  useStylesScoped$('.app { color: red }');
  const count = useSignal(0);
  const double = useComputed$(() => count.value * 2);
  useTask$(({ track }) => console.log(track(count)));
  return <button onClick$={() => count.value++}>{double.value}</button>;
});"#
			.to_string(),
		entry_strategy: EntryStrategy::Smart,
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Prod,
		..TestInput::default()
	})
	.unwrap();
	let segments: Vec<_> = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.collect();
	assert_eq!(segments.len(), 5);
	for segment in segments {
		let is_render = matches!(segment.ctx_name.as_ref(), "component$" | "useStylesScoped$");
		let entry = if is_render {
			"test.tsx_render_App"
		} else {
			"test.tsx_entry_App"
		};
		assert_eq!(
			segment.entry.as_deref(),
			Some(entry),
			"{}",
			segment.ctx_name
		);
	}
}

#[test]
fn example_1() {
	test_input!(TestInput {
		code: r#"
import { $, component, onRender } from '@qwik.dev/core';

export const renderHeader1 = $(() => {
	return (
		<div onClick={$((ctx) => console.log(ctx))}/>
	);
});
const renderHeader2 = component($(() => {
	console.log("mount");
	return render;
}));
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_2() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
export const Header = component$(() => {
	console.log("mount");
	return (
		<div onClick={$((ctx) => console.log(ctx))}/>
	);
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_3() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
export const App = () => {
	const Header = component$(() => {
		console.log("mount");
		return (
			<div onClick={$((ctx) => console.log(ctx))}/>
		);
	});
	return Header;
};
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_4() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
export function App() {
	const Header = component$(() => {
		console.log("mount");
		return (
			<div onClick={$((ctx) => console.log(ctx))}/>
		);
	});
	return Header;
}
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_5() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
export const Header = component$(() => {
	return (
		<>
			<div onClick={(ctx) => console.log("1")}/>
			<div onClick={$((ctx) => console.log("2"))}/>
		</>
	);
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_6() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
export const sym1 = $((ctx) => console.log("1"));
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_7() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Header = component$(() => {
	console.log("mount");
	return (
		<div onClick={$((ctx) => console.log(ctx))}/>
	);
	});

const App = component$(() => {
	return (
		<Header/>
	);
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_8() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Header = component$(() => {
	return $((hola) => {
		const hola = this;
		const {something, styff} = hola;
		const hello = hola.nothere.stuff[global];
		return (
			<Header/>
		);
	});
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_9() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
const Header = $((decl1, {decl2}, [decl3]) => {
	const {decl4, key: decl5} = this;
	let [decl6, ...decl7] = stuff;
	const decl8 = 1, decl9;
	function decl10(decl11, {decl12}, [decl13]) {}
	class decl14 {
		method(decl15, {decl16}, [decl17]) {}
	}
	try{}catch(decl18){}
	try{}catch({decl19}){}
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_10() {
	test_input!(TestInput {
		filename: "project/test.tsx".to_string(),
		code: r#"
import { $, component$ } from '@qwik.dev/core';
const Header = $((decl1, {decl2}, [decl3]) => {

	const hola = ident1.no;
	ident2;
	const a = ident1 + ident3;
	const b = ident1 + ident3;
	ident4(ident5, [ident6], {ident7}, {key: ident8});
	class Some {
		prop = ident9;
		method() {
			return ident10;
		}
	}

	return (
		<div onClick={(ident11) => ident11 + ident12} required={false}/>
	)
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_11() {
	test_input!(TestInput {
		filename: "project/test.tsx".to_string(),
		code: r#"
import { $, component$ } from '@qwik.dev/core';
import {foo, bar as bbar} from "../state";
import * as dep2 from "dep2";
import dep3 from "dep3/something";

export const Header = component$(() => {
	return (
		<Header onClick={$((ev) => dep3(ev))}>
			{dep2.stuff()}{bbar()}
		</Header>
	);
});

export const App = component$(() => {
	return (
		<Header>{foo()}</Header>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Single,
		..TestInput::default()
	});
}

#[test]
fn example_functional_component() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStore } from '@qwik.dev/core';
const Header = component$(() => {
	const thing = useStore();
	const {foo, bar} = foo();

	return (
		<div>{thing}</div>
	);
});
"#
		.to_string(),
		minify: MinifyMode::None,
		..TestInput::default()
	});
}

#[test]
fn example_functional_component_2() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStore } from '@qwik.dev/core';
export const useCounter = () => {
	return useStore({count: 0});
}

export const STEP = 1;

export const App = component$((props) => {
	const state = useCounter();
	const thing = useStore({thing: 0});
	const STEP_2 = 2;

	const count2 = state.count * 2;
	return (
		<div onClick$={() => state.count+=count2 }>
			<span>{state.count}</span>
			{buttons.map(btn => (
				<button
					onClick$={() => state.count += btn.offset + thing + STEP + STEP_2 + props.step}
				>
					{btn.name}
				</button>
			))}

		</div>

	);
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_functional_component_capture_props() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStore } from '@qwik.dev/core';

export const App = component$(({count, rest: [I2, {I3, v1: [I4], I5=v2, ...I6}, I7=v3, ...I8]}) => {
	const state = useStore({count: 0});
	const {rest: [C2, {C3, v1: [C4], C5=v2, ...C6}, C7=v3, ...C8]} = foo();
	return $(() => {
		return (
			<div onClick$={() => state.count += count + total }>
				{I2}{I3}{I4}{I5}{I6}{I7}{I8}
				{C2}{C3}{C4}{C5}{C6}{C7}{C8}
				{v1}{v2}{v3}
			</div>
		)
	});
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_multi_capture() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Foo = component$(({foo}) => {
	const arg0 = 20;
	return $(() => {
		const fn = ({aaa}) => aaa;
		return (
			<div>
				{foo}{fn()}{arg0}
			</div>
		)
	});
})

export const Bar = component$(({bar}) => {
	return $(() => {
		return (
			<div>
				{bar}
			</div>
		)
	});
})
"#
		.to_string(),
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_dead_code() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { deps } from 'deps';

export const Foo = component$(({foo}) => {
	useMount$(() => {
		if (false) {
			deps();
		}
	});
	return (
		<div />
	);
})
"#
		.to_string(),
		minify: MinifyMode::Simplify,
		..TestInput::default()
	});
}

#[test]
fn example_with_tagname() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Foo = component$(() => {
	return $(() => {
		return (
			<div>
			</div>
		)
	});
}, {
	tagName: "my-foo",
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_with_style() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStyles$ } from '@qwik.dev/core';

export const Foo = component$(() => {
	useStyles$('.class {}');
	return (
		<div class="class"/>
	);
}, {
	tagName: "my-foo",
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_props_optimization() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useTask$ } from '@qwik.dev/core';
import { CONST } from 'const';
const getValue = () => 0;
export const Works = component$(({
	count,
	some = 1+2,
	hello = CONST,
	stuff: hey,
	stuffDefault: hey2 = 123,
	...rest}) => {
	console.log(hey, some);
	useTask$(({track}) => {
		track(() => count);
		console.log(count, rest, hey, some, hey2);
	});
	return (
		<div some={some} params={{ some }} class={count} {...rest} override>{count}</div>
	);
});

export const NoWorks2 = component$(({count, stuff: {hey}}) => {
	console.log(hey);
	useTask$(({track}) => {
		track(() => count);
		console.log(count);
	});
	return (
		<div class={count}>{count}</div>
	);
});

export const DynamicDefaults = component$(({count, stuff = getValue(), other: value = getValue()}) => {
	console.log(stuff);
	useTask$(({track}) => {
		track(() => stuff);
		track(() => value);
		console.log(count, stuff, value);
	});
	return (
		<div class={stuff}>{value}</div>
	);
});

export const ReferencedDefault = component$(({first = getValue(second), second}) => (
	<div>{first}{second}</div>
));
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn dynamic_props_defaults_do_not_subscribe_component() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
const getValue = () => 0;
export const DynamicDefault = component$(({ value = getValue() }) => {
	console.log(value);
	return <div>{value}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn dynamic_props_defaults_in_separate_segments() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from '@qwik.dev/core';
const defaults = { showDelay: 100, hideDelay: 200 };
export const Repro = component$(({ showDelay = defaults.showDelay, hideDelay = defaults.hideDelay }) => {
	const open = useSignal(false);
	const show$ = $(() => setTimeout(() => (open.value = true), showDelay));
	const hide$ = $(() => setTimeout(() => (open.value = false), hideDelay));
	return <div onMouseEnter$={show$} onMouseLeave$={hide$} />;
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn nested_segment_param_does_not_collide_with_captured_props() {
	test_input!(TestInput {
		code: r#"
import { component$, useComputed$ } from '@qwik.dev/core';

export const Cmp = component$(({ isOpen, initialFee }) => {
	const networkFee = useComputed$(async ({ track }) => {
		const open = track(() => isOpen?.value ?? true);
		return open ? initialFee : 0;
	});
	return <div>{networkFee.value}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn nested_segments_number_captured_raw_props() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useComputed$ } from '@qwik.dev/core';

export const Cmp = component$(({ isOpen, initialFee }) => {
	const networkFee = useComputed$(async ({ track }) => {
		const inner = $(() => track(() => isOpen.value) + initialFee);
		return inner;
	});
	const other = useComputed$(({ track }) => {
		const deeper = useComputed$(({ track: t2 }) => t2(() => track(() => initialFee)));
		return deeper;
	});
	return <div>{networkFee.value}{other.value}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn nested_segments_number_captured_raw_props_inline() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useComputed$ } from '@qwik.dev/core';

export const Cmp = component$(({ isOpen, initialFee }) => {
	const networkFee = useComputed$(async ({ track }) => {
		const inner = $(() => track(() => isOpen.value) + initialFee);
		return inner;
	});
	const other = useComputed$(({ track }) => {
		const deeper = useComputed$(({ track: t2 }) => t2(() => track(() => initialFee)));
		return deeper;
	});
	return <div>{networkFee.value}{other.value}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn repeated_use_context_destructures_get_distinct_bindings() {
	test_input!(TestInput {
		code: r#"
import { component$, useContext } from '@qwik.dev/core';
import { WalletsContextId, SessionContextId } from './ctx';

export const Cmp = component$(() => {
	const { wallets } = useContext(WalletsContextId);
	const { user } = useContext(SessionContextId);
	return <div>{wallets}{user}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn nested_destructure_rebinding_prop_name() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Cmp = component$((props: { flag?: boolean; className?: string }) => {
	if (props.flag) {
		const { className, ...rest } = props;
		console.log(className, rest);
	}
	const { className, ...rest } = props;
	return <div class={className}>{JSON.stringify(rest)}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn destructured_props_as_jsx_tags() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { Fallback, fallback, getFallback } from './x';

export const Cmp = component$((props: { Model?: any; ui?: any; icons: any; 'my-icon': any }) => {
	const { Model = Fallback, ui = fallback, icons, 'my-icon': Icon } = props;
	return (
		<Model>
			<ui.Home />
			<icons.Star />
			<Icon />
		</Model>
	);
});

export const Cmp2 = component$(({ Model = getFallback() }: { Model?: any }) => {
	return <Model />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn destructured_props_as_jsx_tags_inline() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { Fallback, fallback, getFallback } from './x';

export const Cmp = component$((props: { Model?: any; ui?: any; icons: any; 'my-icon': any }) => {
	const { Model = Fallback, ui = fallback, icons, 'my-icon': Icon } = props;
	return (
		<Model>
			<ui.Home />
			<icons.Star />
			<Icon />
		</Model>
	);
});

export const Cmp2 = component$(({ Model = getFallback() }: { Model?: any }) => {
	return <Model />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn captured_props_as_jsx_tags() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { Fallback, fallback, render } from './x';

export const Cmp = component$(({ Model = Fallback }: { Model?: any }) => {
	return <button onClick$={() => render(<Model />)} />;
});

export const Cmp2 = component$(
	({ Model, ui = fallback, icons, 'my-icon': Icon }: { Model: any; ui?: any; icons: any; 'my-icon': any }) => {
		return (
			<button
				onClick$={() =>
					render(
						<Model>
							<ui.Home />
							<icons.Star />
							<Icon />
						</Model>
					)
				}
			/>
		);
	}
);
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn captured_props_as_jsx_tags_inline() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
import { Fallback, fallback, render } from './x';

export const Cmp = component$(
	({
		Model = Fallback,
		Layout,
		ui = fallback,
		icons,
		'my-icon': Icon,
	}: {
		Model?: any;
		Layout: any;
		ui?: any;
		icons: any;
		'my-icon': any;
	}) => {
		const view = $(() =>
			render(
				<Layout>
					<Model />
					<ui.Home />
					<icons.Star />
					<Icon />
				</Layout>
			)
		);
		return <button onClick$={view} />;
	}
);
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn captured_props_shadowed_in_segment() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { Fallback, render } from './x';

export const Cmp = component$(({ Model = Fallback }: { Model?: any }) => {
	return <button onClick$={() => render(Model, [1].map((Model) => Model))} />;
});

export const Cmp2 = component$(({ Model }: { Model: any }) => {
	return <button onClick$={() => render(<Model />, [1].map((Model) => <Model />))} />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn captured_props_shadowed_in_segment_inline() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
import { Fallback, render } from './x';

export const Cmp = component$(({ Model = Fallback, Layout }: { Model?: any; Layout: any }) => {
	const read = $(() => render(Model, [1].map((Model) => Model)));
	const view = $(() => render(<Layout />, [1].map((Layout) => <Layout />)));
	return <button onClick$={read} onDblClick$={view} />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn should_not_consolidate_loop_params_named_like_props() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export const List = component$(({ item, items }: any) => {
	return <ul>{items.map((item: any) => <li onClick$={() => console.log(item)} />)}</ul>;
});

export const Tabs = component$(({ tab, tabs }: any) => {
	const selected = useSignal('');
	return <div>{tabs.map((tab: string) => <button onClick$={() => (selected.value = tab)} />)}</div>;
});

export const Rows = component$(({ item, items }: any) => {
	return (
		<ul>
			{items.map((item: any, idx: number) => (
				<li onClick$={() => console.log(item)} onDblClick$={() => console.log(idx)} />
			))}
		</ul>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_consolidate_locals_named_like_props() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';
import { render } from './x';

export const Nested = component$(({ Model }: { Model: any }) => {
	return <button onClick$={() => render(Model, [1].map((Model) => $(() => render(Model))))} />;
});

export const Block = component$(({ item, other }: { item: string; other: string }) => {
	if (other) {
		const item = other.toUpperCase();
		return <button onClick$={() => console.log(item)} />;
	}
	return <p>{item}</p>;
});

export const Helper = component$(({ label }: { label: string }) => {
	const renderButton = (label: string) => <button onClick$={() => console.log(label)} />;
	return <div>{renderButton(label + '!')}</div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_loop_params_named_like_imports() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { item } from './x';

export const List = component$(({ items }: { items: string[] }) => {
	console.log(item);
	return <ul>{items.map((item) => <li onClick$={() => console.log(item)} />)}</ul>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn local_shadowing_destructured_prop() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Cmp = component$(({ value }: { value?: string }) => {
	const readInput = (e: any) => {
		const value = e.target.value;
		return value;
	};
	console.log(readInput);
	return <input value={value} />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn destructured_prop_as_computed_key_in_nested_closure() {
	test_input!(TestInput {
		code: r#"
import { component$, useComputed$, untrack } from '@qwik.dev/core';

export const Row = component$(({ index, row, runs }) => {
	const label = useComputed$(() => {
		untrack(() => (runs[index] = (runs[index] || 0) + 1));
		return `row ${index}: ${row.value}`;
	});
	return <button onClick$={() => row.value++}>{label.value}</button>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn destructured_prop_named_like_jsx_tag() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Cmp = component$((props: { title: string; _Item: any }) => {
	const { title, _Item } = props;
	return <_Item><title>{title}</title></_Item>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn jsx_tag_names_are_not_segment_uses() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { icons } from './icons';

const div = Math.random();
const title = Math.random();
const Home = Math.random();
console.log(div, title, Home);

export const Cmp = component$(() => {
	return <div title="hello"><icons.Home /></div>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn jsx_lowercase_tag_outside_segments() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

const div = { size: 1 };
const span = { size: 2 };
console.log(span, <div />);

const Label = () => <span>label</span>;

export const Cmp = component$(() => {
	console.log(div);
	return <Label />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn jsx_member_tag_object_is_captured() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { Home } from './icons';

export const Cmp = component$(() => {
	const ui = { Home };
	const render = $(() => <ui.Home />);
	return <button onClick$={render} />;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn destructured_prop_used_as_member_tag() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Cmp = component$((props: { Model: any }) => {
	const { Model } = props;
	return <Model.Item />;
});

export const Other = component$(({ ui }: { ui: any }) => <ui.Home />);
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn jsx_tag_named_like_inlined_const() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Cmp = component$(() => {
	const title = 'Hello';
	return <title>{title}</title>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn jsx_tag_names_without_jsx_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { title } from './i18n';

export const Logo = <svg title="logo" />;

export const Cmp = component$(() => {
	const div = 1;
	return <div />;
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn jsx_underscore_component_tag() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { _Item } from './item';
import { useRow } from './row';

export const Cmp = component$(() => {
	const _Row = useRow();
	const renderRow = $(() => <_Row />);
	return (
		<div onClick$={renderRow}>
			<_Item onClick$={() => console.log('click')} />
		</div>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_props_wrapping() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from '@qwik.dev/core';
export const Works = component$(({fromProps}) => {
	let fromLocal = useSignal(0);
	return (
		<div
			computed={fromLocal + fromProps}
			local={fromLocal}
			props-wrap={fromProps}
			props-only={{props: fromProps}}
			props={{props: fromProps, local: fromLocal}}
				>
		</div>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_props_wrapping2() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from '@qwik.dev/core';
export const Works = component$((props: { fromProps: number }) => {
	let fromLocal = useSignal(0);
	return (
		<div
			computed={fromLocal + props.fromProps}
			local={fromLocal}
			props-wrap={props.fromProps}
			props-only={{props: props.fromProps}}
			props={{props: props.fromProps, local: fromLocal}}
				>
		</div>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_props_wrapping_children() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from '@qwik.dev/core';
export const Works = component$(({fromProps}) => {
	let fromLocal = useSignal(0);
	return (
		<div>
			{fromLocal}
			{fromProps}
			{fromLocal + fromProps}
			{{props: fromProps}}
			{{local: fromLocal}}
			{{props: fromProps, local: fromLocal}}
		</div>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_props_wrapping_children2() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from '@qwik.dev/core';
export const Works = component$((props) => {
	let fromLocal = useSignal(0);
	return (
		<div>
		  before-
			{fromLocal}
			{props.fromProps}
			{fromLocal + props.fromProps}
			{{props: props.fromProps}}
			{{local: fromLocal}}
			{{props: props.fromProps, local: fromLocal}}
			-after
		</div>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn example_use_optimization() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useTask$ } from '@qwik.dev/core';
import { CONST } from 'const';
export const Works = component$((props) => {
	const {countNested} = useStore({value:{count:0}}).value;
	const countNested2 = countNested;
	const {hello} = countNested2;
	const bye = hello.bye;
	const {ciao} = bye.italian;


	return (
		<div ciao={ciao} >{foo}</div>
	);
});
"#
		.to_string(),
		transpile_jsx: false,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		is_server: Some(false),
		..TestInput::default()
	});
}

#[test]
fn example_optimization_issue_3561() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Issue3561 = component$(() => {
	const props = useStore({
		product: {
		currentVariant: {
			variantImage: 'image',
			variantNumber: 'number',
			setContents: 'contents',
		},
		},
	});
	const {
		currentVariant: { variantImage, variantNumber, setContents } = {},
	} = props.product;

	console.log(variantImage, variantNumber, setContents)

	return <p></p>;
	});
"#
		.to_string(),
		transpile_jsx: false,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		is_server: Some(false),
		..TestInput::default()
	});
}

#[test]
fn example_optimization_issue_4386() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const FOO_MAPPING = {
	A: 1,
	B: 2,
	C: 3,
	};

	export default component$(() => {
	const key = 'A';
	const value = FOO_MAPPING[key];

	return <>{value}</>;
	});
"#
		.to_string(),
		transpile_jsx: false,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		is_server: Some(false),
		..TestInput::default()
	});
}

#[test]
fn example_optimization_issue_3542() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const AtomStatus = component$(({ctx,atom})=>{
	let status = atom.status;
	if(!atom.real) {
		status="WILL-VANISH"
	} else if (JSON.stringify(atom.atom)==JSON.stringify(atom.real)) {
		status="WTFED"
	}
	return (
		<span title={atom.ID} onClick$={(ev)=>atomStatusClick(ctx,ev,[atom])} class={["atom",status,ctx.store[atom.ID]?"selected":null]}>
		</span>
	);
})
"#
		.to_string(),
		transpile_jsx: false,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		is_server: Some(false),
		..TestInput::default()
	});
}

#[test]
fn example_optimization_issue_3795() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Issue3795 = component$(() => {
	let base = "foo";
	const firstAssignment = base;
	base += "bar";
	const secondAssignment = base;
	return (
		<div id='issue-3795-result'>{firstAssignment} {secondAssignment}</div>
	)
	});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		transpile_jsx: true,
		is_server: Some(false),
		..TestInput::default()
	});
}

#[test]
fn example_drop_side_effects() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { server$ } from '@qwik.dev/router';
import { clientSupabase } from 'supabase';
import { Client } from 'openai';
import { secret } from './secret';
import { sideEffect } from './secret';

const supabase = clientSupabase();
const dfd = new Client(secret);

(function() {
	console.log('run');
	})();
	(() => {
	console.log('run');
	})();

sideEffect();

export const api = server$(() => {
	supabase.from('ffg').do(dfd);
});

export default component$(() => {
	return (
		<button onClick$={() => await api()}></button>
	)
	});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Segment,
		strip_ctx_name: Some(vec!["server".into()]),
		transpile_ts: true,
		transpile_jsx: true,
		is_server: Some(false),
		mode: EmitMode::Dev,
		..TestInput::default()
	});
}

#[test]
fn example_reg_ctx_name_segments() {
	test_input!(TestInput {
		code: r#"
import { $, component$, server$ } from '@qwik.dev/core';
import { foo } from './foo';
export const Works = component$((props) => {
	const text = 'hola';
	return (
		<>
		<div onClick$={server$(() => console.log('in server', text))}></div>
		<div onClick$={() => foo()}></div>
		</>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		reg_ctx_name: Some(vec!["server".into()]),
		strip_event_handlers: true,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn only_server_dollar_registers_rpc_symbols() {
	let output = test_input!(TestInput {
		code: r#"
import { server$, serverCokolwiek$ } from './marker';
export const rpc = server$(() => 'rpc');
export const internal = serverCokolwiek$(() => 'internal');
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		reg_ctx_name: Some(vec!["server".into()]),
		transpile_ts: true,
		..TestInput::default()
	})
	.unwrap();
	let code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");
	assert_eq!(code.matches("_regSymbol(").count(), 1, "{code}");
}

#[test]
fn reports_import_used_only_in_stripped_segment() {
	let output = test_input!(TestInput {
		code: r#"
import { component$, useVisibleTask$ } from '@qwik.dev/core';
import { ping } from '~/shared/visible-task-server-fn';

export const App = component$(() => {
	useVisibleTask$(async () => {
		await ping();
	});
	return <div>hi</div>;
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		strip_ctx_name: Some(vec!["useVisibleTask".into()]),
		strip_event_handlers: true,
		transpile_ts: true,
		transpile_jsx: true,
		is_server: Some(true),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	let root_module = output
		.modules
		.iter()
		.find(|module| !module.is_entry && module.segment.is_none())
		.expect("root module should exist");
	let visible_task_import: Atom = "~/shared/visible-task-server-fn".into();

	assert!(
		root_module.imports.contains(&visible_task_import),
		"root module should report imports used before stripping, got {:?}",
		root_module.imports
	);
}

#[test]
fn reports_dynamic_import_used_only_in_stripped_segment() {
	let output = test_input!(TestInput {
		code: r#"
import { component$, useVisibleTask$ } from '@qwik.dev/core';

export const App = component$(() => {
	useVisibleTask$(async () => {
		const { ping } = await import('~/shared/visible-task-server-fn');
		await ping();
	});
	return <div>hi</div>;
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		strip_ctx_name: Some(vec!["useVisibleTask".into()]),
		strip_event_handlers: true,
		transpile_ts: true,
		transpile_jsx: true,
		is_server: Some(true),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	let root_module = output
		.modules
		.iter()
		.find(|module| !module.is_entry && module.segment.is_none())
		.expect("root module should exist");
	let visible_task_import: Atom = "~/shared/visible-task-server-fn".into();

	assert!(
		root_module.imports.contains(&visible_task_import),
		"root module should report dynamic imports used before stripping, got {:?}",
		root_module.imports
	);
}

#[test]
fn example_reg_ctx_name_segments_inlined() {
	test_input!(TestInput {
		code: r#"
import { $, component$, server$ } from '@qwik.dev/core';
export const Works = component$((props) => {
	const text = 'hola';
	return (
		<div onClick$={server$(() => console.log('in server', text))}></div>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		reg_ctx_name: Some(vec!["server".into()]),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_reg_ctx_name_segments_hoisted() {
	test_input!(TestInput {
		code: r#"
import { $, component$, server$, useStyle$ } from '@qwik.dev/core';

export const Works = component$((props) => {
	useStyle$(STYLES);
	const text = 'hola';
	return (
		<div onClick$={server$(() => console.log('in server', text))}></div>
	);
});

const STYLES = '.class {}';
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		reg_ctx_name: Some(vec!["server".into()]),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}
#[test]
fn example_lightweight_functional() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Foo = component$((props) => {
	return (
		<div>
			<Button {...props} />
			<ButtonArrow {...props} />
		</div>
	);
}, {
	tagName: "my-foo",
});

export function Button({text, color}) {
	return (
		<button onColor$={color} onClick$={()=>console.log(text, color)}>{text}</button>
	);
}

export const ButtonArrow = ({text, color}) => {
	return (
		<button onColor$={color} onClick$={()=>console.log(text, color)}>{text}</button>
	);
}
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_invalid_references() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

const I1 = 12;
const [I2, {I3, v1: [I4], I5=v2, ...I6}, I7=v3, ...I8] = obj;
function I9() {}
class I10 {}

export const App = component$(({count}) => {
	console.log(I1, I2, I3, I4, I5, I6, I7, I8, I9);
	console.log(itsok, v1, v2, v3, obj);
	return $(() => {
		return (
			<I10></I10>
		)
	});
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_invalid_segment_expr1() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStyles$ } from '@qwik.dev/core';
import css1 from './global.css';
import css2 from './style.css';

export const App = component$(() => {
	const style = `${css1}${css2}`;
	useStyles$(style);
	const render = () => {
		return (
			<div></div>
		)
	};
	return $(render);
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_capture_imports() {
	test_input!(TestInput {
		code: r#"
import { component$, useStyles$ } from '@qwik.dev/core';
import css1 from './global.css';
import css2 from './style.css';
import css3 from './style.css';

export const App = component$(() => {
	useStyles$(`${css1}${css2}`);
	useStyles$(css3);
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_reexport_imported_styles() {
	test_input!(TestInput {
		code: r#"
import { component$, useStyles$ } from '@qwik.dev/core';
import data from './styles.json' with { type: 'json' };

export const App = component$(() => {
	useStyles$(data);
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_capturing_fn_class() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const App = component$(() => {
	function hola() {
		console.log('hola');
	}
	class Thing {}
	class Other {}

	return $(() => {
		hola();
		new Thing();
		return (
			<div></div>
		)
	});
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_renamed_exports() {
	test_input!(TestInput {
		code: r#"
import { component$ as Component, $ as onRender, useStore } from '@qwik.dev/core';

export const App = Component((props) => {
	const state = useStore({thing: 0});

	return onRender(() => (
		<div>{state.thing}</div>
	));
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_exports() {
	test_input!(TestInput {
		filename: "project/test.tsx".to_string(),
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const [a, {b, v1: [c], d=v2, ...e}, f=v3, ...g] = obj;

const exp1 = 1;
const internal = 2;
export {exp1, internal as expr2};

export function foo() { }
export class bar {}

export default function DefaultFn() {}

export const Header = component$(() => {
	return $(() => (
		<Footer>
			<div>{a}{b}{c}{d}{e}{f}{exp1}{internal}{foo}{bar}{DefaultFn}</div>
			<div>{v1}{v2}{v3}{obj}</div>
		</Footer>
	))
});

export const Footer = component$();
"#
		.to_string(),
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn issue_117() {
	test_input!(TestInput {
		filename: "project/test.tsx".to_string(),
		code: r#"
export const cache = patternCache[cacheKey] || (patternCache[cacheKey]={});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Single,
		..TestInput::default()
	});
}

#[test]
fn example_jsx() {
	test_input!(TestInput {
		code: r#"
import { $, component$, h, Fragment } from '@qwik.dev/core';

export const Lightweight = (props) => {
	return (
		<div>
			<>
				<div/>
				<button {...props}/>
			</>
		</div>
	)
};

export const Foo = component$((props) => {
	return $(() => {
		return (
			<div>
				<>
					<div class="class"/>
					<div class="class"></div>
					<div class="class">12</div>
				</>
				<div class="class">
					<Lightweight {...props}/>
				</div>
				<div class="class">
					<div/>
					<div/>
					<div/>
				</div>
				<div class="class">
					{children}
				</div>
			</div>
		)
	});
}, {
	tagName: "my-foo",
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_jsx_listeners() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

export const Foo = component$(() => {

	return $(() => {
		const handler = $(() => console.log('reused'));
		return (
			<div
				onClick$={()=>console.log('onClick$')}
				onDocumentScroll$={()=>console.log('onDocumentScroll')}
				onDocumentScroll$={()=>console.log('onWindowScroll')}

				on-cLick$={()=>console.log('on-cLick$')}
				onDocument-sCroll$={()=>console.log('onDocument-sCroll')}
				onDocument-scroLL$={()=>console.log('onDocument-scroLL')}

				host:onClick$={()=>console.log('host:onClick$')}
				host:onDocumentScroll$={()=>console.log('host:onDocument:scroll')}
				host:onDocumentScroll$={()=>console.log('host:onWindow:scroll')}

				onKeyup$={handler}
				onDocument:keyup$={handler}
				onWindow:keyup$={handler}

				custom$={()=>console.log('custom')}
			/>
		)
	});
}, {
	tagName: "my-foo",
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_qwik_conflict() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStyles } from '@qwik.dev/core';
import { qrl } from '@qwik.dev/core/what';

export const hW = 12;
export const handleWatch = 42;

const componentQrl = () => console.log('not this', qrl());

componentQrl();
export const Foo = component$(() => {
	useStyles$('thing');
	const qwik = hW + handleWatch;
	console.log(qwik);
	const qrl = 23;
	return (
		<div onClick$={()=> console.log(qrl)}/>
	)
}, {
	tagName: "my-foo",
});

export const Root = component$(() => {
	useStyles($('thing'));
	return $(() => {
		return (
			<div/>
		)
	});
}, {
	tagName: "my-foo",
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_fix_dynamic_import() {
	test_input!(TestInput {
		filename: "project/folder/test.tsx".to_string(),
		code: r#"
import { $, component$ } from '@qwik.dev/core';
import thing from "../state";

export function foo() {
	return import("../foo/state2")
}

export const Header = component$(() => {
	return (
		<div>
			{import("../folder/state3")}
			{thing}
		</div>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Single,
		..TestInput::default()
	});
}

#[test]
fn example_custom_inlined_functions() {
	test_input!(TestInput {
		code: r#"
import { component$, $, useStore, wrap, useEffect } from '@qwik.dev/core';

export const useMemoQrl = (qrt) => {
	useEffect(qrt);
};

export const useMemo$ = wrap(useMemoQrl);

export const App = component$((props) => {
	const state = useStore({count: 0});
	useMemo$(() => {
		console.log(state.count);
	});
	return $(() => (
		<div>{state.count}</div>
	));
});

export const Lightweight = (props) => {
	useMemo$(() => {
		console.log(state.count);
	});
};
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_missing_custom_inlined_functions() {
	test_input!(TestInput {
		code: r#"
import { component$ as Component, $ as onRender, useStore, wrap, useEffect } from '@qwik.dev/core';


export const useMemo$ = (qrt) => {
	useEffect(qrt);
};

export const App = component$((props) => {
	const state = useStore({count: 0});
	useMemo$(() => {
		console.log(state.count);
	});
	return $(() => (
		<div>{state.count}</div>
	));
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_skip_transform() {
	test_input!(TestInput {
		code: r#"
import { component$ as Component, $ as onRender } from '@qwik.dev/core';

export const handler = $(()=>console.log('hola'));

export const App = component$((props) => {
	useStyles$('hola');
	return $(() => (
		<div>{state.thing}</div>
	));
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_explicit_ext_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$, $, useStyles$ } from '@qwik.dev/core';

export const App = component$((props) => {
	useStyles$('hola');
	return $(() => (
		<div></div>
	));
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_explicit_ext_no_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$, $, useStyles$ } from '@qwik.dev/core';

export const App = component$((props) => {
	useStyles$('hola');
	return $(() => (
		<div></div>
	));
});
"#
		.to_string(),
		explicit_extensions: true,
		entry_strategy: EntryStrategy::Single,
		..TestInput::default()
	});
}

#[test]
fn example_jsx_import_source() {
	test_input!(TestInput {
		code: r#"
/* @jsxImportSource react */

import { qwikify$ } from './qwikfy';

export const App = () => (
	<div onClick$={()=>console.log('App')}></div>
);

export const App2 = qwikify$(() => (
	<div onClick$={()=>console.log('App2')}></div>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_prod_node() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Foo = component$(() => {
	return (
		<div>
			<div onClick$={() => console.log('first')}/>
			<div onClick$={() => console.log('second')}/>
			<div onClick$={() => console.log('third')}/>
		</div>
	);
});
"#
		.to_string(),
		mode: EmitMode::Prod,
		..TestInput::default()
	});
}

#[test]
fn example_use_client_effect() {
	test_input!(TestInput {
		code: r#"
import { component$, useBrowserVisibleTask$, useStore, useStyles$ } from '@qwik.dev/core';

export const Child = component$(() => {
	const state = useStore({
		count: 0
	});

	// Double count watch
	useBrowserVisibleTask$(() => {
		const timer = setInterval(() => {
		state.count++;
		}, 1000);
		return () => {
		clearInterval(timer);
		}
	});

	return (
		<div>
		{state.count}
	</div>
	);
});

"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_inlined_entry_strategy() {
	test_input!(TestInput {
		code: r#"
import { component$, useBrowserVisibleTask$, useStore, useStyles$ } from '@qwik.dev/core';
import { thing } from './sibling';
import mongodb from 'mongodb';

export const Child = component$(() => {

	useStyles$('somestring');
	const state = useStore({
		count: 0
	});

	// Double count watch
	useBrowserVisibleTask$(() => {
		state.count = thing.doStuff() + import("./sibling");
	});

	return (
		<div onClick$={() => console.log(mongodb)}>
		</div>
	);
});

"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn example_default_export() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { sibling } from './sibling';

export default component$(() => {
	return (
		<div onClick$={() => console.log(mongodb, sibling)}>
		</div>
	);
});

"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		filename: "src/routes/_repl/[id]/[[...slug]].tsx".into(),
		entry_strategy: EntryStrategy::Smart,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_default_export_index() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
	return (
		<div onClick$={() => console.log(mongodb)}>
		</div>
	);
});

"#
		.to_string(),
		filename: "src/components/mongo/index.tsx".into(),
		entry_strategy: EntryStrategy::Inline,
		..TestInput::default()
	});
}

#[test]
fn example_default_export_invalid_ident() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
	return (
		<div onClick$={() => console.log(mongodb)}>
		</div>
	);
});

"#
		.to_string(),
		filename: "src/components/mongo/404.tsx".into(),
		..TestInput::default()
	});
}

#[test]
fn example_parsed_inlined_qrls() {
	test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useStore, jsxs, jsx, useLexicalScope } from '@qwik.dev/core';

export const App = /*#__PURE__*/ componentQrl(inlinedQrl(()=>{
	useStyles$(inlinedQrl(STYLES, "STYLES_odz7dfdfdM"));
	useStyles$(inlinedQrl(STYLES, "STYLES_odzdfdfdM"));

	const store = useStore({
		count: 0
	});
	return /*#__PURE__*/ jsxs("div", {
		children: [
			/*#__PURE__*/ jsxs("p", {
				children: [
					"Count: ",
					store.count
				]
			}),
			/*#__PURE__*/ jsx("p", {
				children: /*#__PURE__*/ jsx("button", {
					onClick$: inlinedQrl(()=>{
						const [store] = useLexicalScope();
						return store.count++;
					}, "App_component_div_p_button_onClick_odz7eidI4GM", [
						store
					]),
					children: "Click"
				})
			})
		]
	});
}, "App_component_Fh88JClhbC0"));

export const STYLES = ".red { color: red; }";

"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		mode: EmitMode::Prod,
		transpile_ts: false,
		..TestInput::default()
	});
}

#[test]
fn example_use_server_mount() {
	test_input!(TestInput {
		code: r#"
import { component$, useTask$, useStore, useStyles$ } from '@qwik.dev/core';
import mongo from 'mongodb';
import redis from 'redis';

export const Parent = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useTask$(async () => {
		state.text = await mongo.users();
		redis.set(state.text);
	});

	return (
		<div onClick$={() => console.log('parent')}>
			{state.text}
		</div>
	);
});

export const Child = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useTask$(async () => {
		state.text = await mongo.users();
	});

	return (
		<div onClick$={() => console.log('child')}>
			{state.text}
		</div>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Smart,
		..TestInput::default()
	});
}

#[test]
fn example_manual_chunks() {
	test_input!(TestInput {
		code: r#"
import { component$, useTask$, useStore, useStyles$ } from '@qwik.dev/core';
import mongo from 'mongodb';
import redis from 'redis';

export const Parent = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useTask$(async () => {
		state.text = await mongo.users();
		redis.set(state.text);
	});

	return (
		<div onClick$={() => console.log('parent')}>
			{state.text}
		</div>
	);
});

export const Child = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useTask$(async () => {
		state.text = await mongo.users();
	});

	return (
		<div onClick$={() => console.log('child')}>
			{state.text}
		</div>
	);
});
"#
		.to_string(),
		// filler to maintain line offsets
		// this is a test for manual chunks
		// which are no longer used in the optimizer
		//
		transpile_ts: true,
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Smart,
		..TestInput::default()
	});
}

#[test]
fn example_strip_exports_unused() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import mongodb from 'mongodb';

export const onGet = () => {
	const data = mongodb.collection.whatever;
	return {
		body: {
		data
		}
	}
};

export default component$(()=> {
	return <div>cmp</div>
});
"#
		.to_string(),
		strip_exports: Some(vec!["onGet".into()]),
		..TestInput::default()
	});
}

#[test]
fn example_strip_exports_used() {
	test_input!(TestInput {
		code: r#"
import { component$, useResource$ } from '@qwik.dev/core';
import mongodb from 'mongodb';

export const onGet = () => {
	const data = mongodb.collection.whatever;
	return {
		body: {
		data
		}
	}
};

export default component$(()=> {
	useResource$(() => {
		return onGet();
	})
	return <div>cmp</div>
});
"#
		.to_string(),
		strip_exports: Some(vec!["onGet".into()]),
		..TestInput::default()
	});
}

#[test]
fn example_strip_server_code() {
	test_input!(TestInput {
		code: r#"
import { component$, serverLoader$, serverStuff$, $, client$, useStore, useTask$ } from '@qwik.dev/core';
import { isServer } from '@qwik.dev/core';
import mongo from 'mongodb';
import redis from 'redis';
import { handler } from 'serverless';

export const Parent = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useTask$(async () => {
		if (!isServer) return;
		state.text = await mongo.users();
		redis.set(state.text);
	});

	serverStuff$(async () => {
		// should be removed too
		const a = $(() => {
			// from $(), should not be removed
		});
		const b = client$(() => {
			// from clien$(), should not be removed
		});
		return [a,b];
	})

	serverLoader$(handler);

	useTask$(() => {
		// Code
	});

	return (
		<div onClick$={() => console.log('parent')}>
			{state.text}
		</div>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Segment,
		strip_ctx_name: Some(vec!["server".into()]),
		mode: EmitMode::Prod,
		..TestInput::default()
	});
}

#[test]
fn example_server_auth() {
	test_input!(TestInput {
		code: r#"
import GitHub from '@auth/core/providers/github'
import Facebook from 'next-auth/providers/facebook'
import Google from 'next-auth/providers/google'
import {serverAuth$, auth$} from '@auth/qwik';

export const { onRequest, logout, getSession, signup } = serverAuth$({
	providers: [
	GitHub({
		clientId: process.env.GITHUB_ID,
		clientSecret: process.env.GITHUB_SECRET
	}),
	Facebook({
		clientId: import.meta.env.FACEBOOK_ID,
		clientSecret: import.meta.env.FACEBOOK_SECRET
	}),
	Google({
		clientId: process.env.GOOGLE_ID,
		clientSecret: process.env.GOOGLE_SECRET
	})
	]
});

export const { onRequest, logout, getSession, signup } = auth$({
	providers: [
	GitHub({
		clientId: process.env.GITHUB_ID,
		clientSecret: process.env.GITHUB_SECRET
	}),
	Facebook({
		clientId: process.env.FACEBOOK_ID,
		clientSecret: process.env.FACEBOOK_SECRET
	}),
	Google({
		clientId: process.env.GOOGLE_ID,
		clientSecret: process.env.GOOGLE_SECRET
	})
	]
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Segment,
		..TestInput::default()
	});
}

#[test]
fn example_strip_client_code() {
	test_input!(TestInput {
		code: r#"
import { component$, useClientMount$, useStore, useTask$ } from '@qwik.dev/core';
import mongo from 'mongodb';
import redis from 'redis';
import threejs from 'threejs';
import { a } from './keep';
import { b } from '../keep2';
import { c } from '../../remove';

export const Parent = component$(() => {
	const state = useStore({
		text: ''
	});

	// Double count watch
	useClientMount$(async () => {
		state.text = await mongo.users();
		redis.set(state.text, a, b, c);
	});

	useTask$(() => {
		// Code
	});

	return (
		<div
			shouldRemove$={() => state.text}
			onClick$={() => console.log('parent', state, threejs)}
		>
			<Div
				onClick$={() => console.log('keep')}
				render$={() => state.text}
			/>
			{state.text}
		</div>
	);
});
"#
		.to_string(),
		filename: "components/component.tsx".into(),
		transpile_ts: true,
		transpile_jsx: true,
		entry_strategy: EntryStrategy::Inline,
		strip_ctx_name: Some(vec!["useClientMount$".into()]),
		strip_event_handlers: true,
		..TestInput::default()
	});
}

#[test]
fn issue_150() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { hola } from 'sdfds';

export const Greeter = component$(() => {
	const stuff = useStore();
	return $(() => {
		return (
			<div
				class={{
					'foo': true,
					'bar': stuff.condition,
					'baz': hola ? 'true' : 'false',
				}}
			/>
		)
	});
});

const d = $(()=>console.log('thing'));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_input_bind() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';

export const Greeter = component$(() => {
	const value = useSignal(0);
	const checked = useSignal(false);
	const stuff = useSignal();
	return (
		<>
			<input bind:value={value} />
			<input bind:checked={checked} />
			<input bind:stuff={stuff} />
			<div>{value}</div>
			<div>{value.value}</div>
		</>

	)
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Prod,
		..TestInput::default()
	});
}

#[test]
fn example_import_assertion() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import json from "./foo.json" assert { type: "json" };

export const Greeter = component$(() => {
	return json;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn support_windows_paths() {
	let res = test_input!(TestInput {
		filename: r"components\apps\apps.tsx".to_string(),
		src_dir: r"C:\users\apps".to_string(),
		code: r#"
import { component$ } from '@qwik.dev/core';
export const Greeter = component$(() => <div/>)
"#
		.to_string(),
		transpile_jsx: true,
		is_server: Some(false),
		entry_strategy: EntryStrategy::Segment,
		..TestInput::default()
	})
	.unwrap();
	// verify that none of the modules have a path that contains backslashes
	for module in res.modules {
		assert!(!module.path.contains('\\'));
	}
}
// filler to retain assertion line numbers
//
//
//
//
//

#[test]
fn issue_476() {
	test_input!(TestInput {
		code: r#"
import { Counter } from "./counter.tsx";

export const Root = () => {
	return (
		<html>
			<head>
				<meta charset="utf-8" />
				<title>Qwik Blank App</title>
			</head>
			<body>
				<Counter initial={3} />
			</body>
		</html>
	);
};
"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,
		..TestInput::default()
	});
}

#[test]
fn issue_964() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App = component$(() => {
	console.log(function*(lo: any, t: any) {
	console.log(yield (yield lo)(t.href).then((r) => r.json()));
	});

	return <p>Hello Qwik</p>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_immutable_analysis() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, $ } from '@qwik.dev/core';
import importedValue from 'v';
import styles from './styles.module.css';

export const App = component$((props) => {
	const {Model} = props;
	const state = useStore({count: 0});
	const remove = $((id: number) => {
		const d = state.data;
		d.splice(
			d.findIndex((d) => d.id === id),
			1
		)
		});
	return (
		<>
			<p class="stuff" onClick$={props.onClick$}>Hello Qwik</p>
			<Div
				class={styles.foo}
				document={window.document}
				onClick$={props.onClick$}
				onEvent$={() => console.log('stuff')}
				transparent$={() => {console.log('stuff')}}
				immutable1="stuff"
				immutable2={{
					foo: 'bar',
					baz: importedValue ? true : false,
				}}
				immutable3={2}
				immutable4$={(ev) => console.log(state.count)}
				immutable5={[1, 2, importedValue, null, {}]}
			>
				<p>Hello Qwik</p>
			</Div>
			{[].map(() => (
				<Model
					class={state}
					remove$={remove}
					mutable1={{
						foo: 'bar',
						baz: state.count ? true : false,
					}}
					mutable2={(() => console.log(state.count))()}
					mutable3={[1, 2, state, null, {}]}
				/>
			))}
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_ts_enums_issue_1341() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

enum Thing {
	A,
	B
}

export const App = component$(() => {
	console.log(Thing.A);
	return (
		<>
			<p class="stuff">Hello Qwik</p>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_ts_enums_no_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export enum Thing {
	A,
	B
}

export const App = component$(() => {
	console.log(Thing.A);
	return (
		<>
			<p class="stuff">Hello Qwik</p>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,

		..TestInput::default()
	});
}

#[test]
fn example_ts_enums() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export enum Thing {
	A,
	B
}

export const App = component$(() => {
	console.log(Thing.A);
	return (
		<>
			<p class="stuff">Hello Qwik</p>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn special_jsx() {
	test_input!(TestInput {
		code: r#"
// don't transpile jsx with non-plain-object props
import { jsx } from '@qwik.dev/core';

export const App = () => {
    const props = {}
    return jsx('div', props, 'Hello Qwik');
}
"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,
		..TestInput::default()
	});
}

#[test]
fn example_dev_mode() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$(() => {
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});
"#
		.to_string(),
		mode: EmitMode::Dev,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_dev_mode_inlined() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$(() => {
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});
"#
		.to_string(),
		mode: EmitMode::Dev,
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_transpile_jsx_only() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props) => {
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});
"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_spread_jsx() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { useDocumentHead, useLocation } from '@qwik.dev/router';

/**
 * The RouterHead component is placed inside of the document `<head>` element.
 */
export const RouterHead = component$(() => {
	const head = useDocumentHead();
	const loc = useLocation();

	return (
	<>
		<title>{head.title}</title>

		<link rel="canonical" href={loc.href} />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<link rel="icon" type="image/svg+xml" href="/favicon.svg" />

		{head.meta.map((m) => (
			<meta {...m} />
		))}

		{head.links.map((l) => (
			<link {...l} key={l.key} />
		))}

		{head.styles.map((s) => (
			<style {...s.props} dangerouslySetInnerHTML={s.style} key={s.key} />
		))}
	</>
	);
});"#
			.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_moved_helper_spread_with_key() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

const Item = (props: { href: string }) => <a href={props.href} />;
const List = (props: { links: { href: string }[] }) => (
	<div>{props.links.map((link) => <Item key={link.href} {...link} />)}</div>
);

export const Cmp = component$(() => <List links={[{ href: '/a' }]} />);
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_export_issue() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

const App = component$(() => {
	return (
		<div>hola</div>
	);
});


export const Root = component$((props: Stuff) => {
	return (
		<App/>
	);
});

const Other = 12;
export { Other as App };

export default App;
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_jsx_keyed() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props: Stuff) => {
	return (
		<>
			<Cmp key="stuff"></Cmp>
			<Cmp></Cmp>
			<Cmp prop="23"></Cmp>
			<Cmp prop="23" key={props.stuff}></Cmp>
			<p key={props.stuff}>Hello Qwik</p>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_jsx_keyed_dev() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props: Stuff) => {
	return (
		<>
			<Cmp key="stuff"></Cmp>
			<Cmp></Cmp>
			<Cmp prop="23"></Cmp>
			<Cmp prop="23" key={props.stuff}></Cmp>
			<p key={props.stuff}>Hello Qwik</p>
		</>
	);
});
"#
		.to_string(),
		filename: "project/index.tsx".into(),
		src_dir: "/src/project".into(),
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Dev,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_mutable_children() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, Slot, Fragment } from '@qwik.dev/core';
import Image from './image.jpg?jsx';

export function Fn1(props: Stuff) {
	return (
		<>
			<div>{prop < 2 ? <p>1</p> : <Stuff>2</Stuff>}</div>
		</>
	);
}

export function Fn2(props: Stuff) {
	return (
		<div>{prop.value && <Stuff></Stuff>}<div></div></div>
	);
}

export function Fn3(props: Stuff) {
	if (prop.value) {
		return (
			<Stuff></Stuff>
		);
	}
	return (
		<div></div>
	);
}

export function Fn4(props: Stuff) {
	if (prop.value) {
		return (
			<div></div>
		);
	}
	return (
		<Stuff></Stuff>
	);
}

export const Arrow = (props: Stuff) => <div>{prop < 2 ? <p>1</p> : <Stuff>2</Stuff>}</div>;

export const AppDynamic1 = component$((props: Stuff) => {
	return (
		<>
			<div>{prop < 2 ? <p>1</p> : <Stuff>2</Stuff>}</div>
		</>
	);
});
export const AppDynamic2 = component$((props: Stuff) => {
	return (
		<div>{prop.value && <Stuff></Stuff>}<div></div></div>
	);
});

export const AppDynamic3 = component$((props: Stuff) => {
	if (prop.value) {
		return (
			<Stuff></Stuff>
		);
	}
	return (
		<div></div>
	);
});

export const AppDynamic4 = component$((props: Stuff) => {
	if (prop.value) {
		return (
			<div></div>
		);
	}
	return (
		<Stuff></Stuff>
	);
});

export const AppStatic = component$((props: Stuff) => {
	return (
		<>
			<div>Static {f ? 1 : 3}</div>
			<div>{prop < 2 ? <p>1</p> : <p>2</p>}</div>

			<div>{prop.value && <div></div>}</div>
			<div>{prop.value && <Fragment><Slot></Slot></Fragment>}</div>
			<div>{prop.value && <><div></div></>}</div>
			<div>{prop.value && <Image/>}</div>
			<div>Static {f ? 1 : 3}</div>
			<div>Static</div>
			<div>Static {props.value}</div>
			<div>Static {stuff()}</div>
			<div>Static {stuff()}</div>
		</>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_immutable_function_components() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, Slot } from '@qwik.dev/core';

export const App = component$((props: Stuff) => {
	return (
		<div>
			<Slot/>
		</div>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}
#[test]
fn example_transpile_ts_only() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props: Stuff) => {
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: true,
		transpile_jsx: false,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_class_name() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App2 = component$(() => {
	const signal = useSignal();
	const computed = signal.value + 'foo';
	return (
		<>
			<div className="hola"></div>
			<div className={signal.value}></div>
			<div className={signal}></div>
			<div className={computed}></div>

			<Foo className="hola"></Foo>
			<Foo className={signal.value}></Foo>
			<Foo className={signal}></Foo>
			<Foo className={computed}></Foo>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_preserve_filenames() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props) => {
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Inline,
		transpile_ts: false,
		transpile_jsx: true,
		preserve_filenames: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_preserve_filenames_segments() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$((props: Stuff) => {
	foo();
	return (
		<Cmp>
			<p class="stuff" onClick$={() => console.log('warn')}>Hello Qwik</p>
		</Cmp>
	);
});

export const foo = () => console.log('foo');
"#
		.to_string(),
		entry_strategy: EntryStrategy::Segment,
		transpile_ts: true,
		transpile_jsx: true,
		preserve_filenames: true,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_build_server() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, isDev, isServer as isServer2 } from '@qwik.dev/core';
import { isServer, isBrowser as isb } from '@qwik.dev/core/build';
import { mongodb } from 'mondodb';
import { threejs } from 'threejs';

import L from 'leaflet';

export const functionThatNeedsWindow = () => {
  if (isb) {
    console.log('l', L);
    console.log('hey');
    window.alert('hey');
  }
};

export const App = component$(() => {
	useMount$(() => {
		if (isServer) {
			console.log('server', mongodb());
		}
		if (isb) {
			console.log('browser', new threejs());
		}
	});
	return (
		<Cmp>
			{isServer2 && <p>server</p>}
			{isb && <p>server</p>}
		</Cmp>
	);
});
"#
		.to_string(),
		is_server: Some(true),
		mode: EmitMode::Prod,
		..TestInput::default()
	});
}

#[test]
fn example_derived_signals_div() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, mutable } from '@qwik.dev/core';

import {dep} from './file';
import styles from './styles.module.css';

export const App = component$((props) => {
	const signal = useSignal(0);
	const store = useStore({});
	const count = props.counter.count;

	return (
		<div
			class={{
				even: count % 2 === 0,
				odd: count % 2 === 1,
				stable0: true,
				hidden: false,
			}}
			staticClass={styles.foo}
			staticDocument={window.document}
			staticText="text"
			staticText2={`text`}
			staticNumber={1}
			staticBoolean={true}
			staticExpr={`text${12}`}
			staticExpr2={typeof `text${12}` === 'string' ? 12 : 43}

			signal={signal}
			signalValue={signal.value}
			signalComputedValue={12 + signal.value}

			store={store.address.city.name}
			storeComputed={store.address.city.name ? 'true' : 'false'}

			dep={dep}
			depAccess={dep.thing}
			depComputed={dep.thing + 'stuff'}

			global={globalThing}
			globalAccess={globalThing.thing}
			globalComputed={globalThing.thing + 'stuff'}


			noInline={signal.value()}
			noInline2={signal.value + unknown()}
			noInline3={mutable(signal)}
			noInline4={signal.value + dep}
		/>

	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_issue_4438() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export const App = component$(() => {
	const toggle = useSignal(false);
	return (
		<>
			<div data-nu={toggle.value ? $localize`singular` : 'plural'}></div>
			<div>{toggle.value ? $localize`singular` : $localize`plural`}</div>
		</>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_derived_signals_children() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, mutable } from '@qwik.dev/core';

import {dep} from './file';

export const TextContent = component$((props) => {
	return (
		<>
			<div>data-nu: {props['data-nu']}</div>
			<div>class: {props.class}</div>
		</>
	);
});

export const App = component$(() => {
	const signal = useSignal(0);
	const store = useStore({});
	return (
		<>
			<div>text</div>
			<div>{`text`}</div>
			<div>{1}</div>
			<div>{true}</div>
			<div>{`text${12}`}</div>
			<div>{typeof `text${12}` === 'string' ? 12 : 43}</div>
			<div>{signal}</div>
			<div>{signal.value}</div>
			<div>{12 + signal.value}</div>
			<div>{store.address.city.name}</div>
			<div>{store.address.city.name ? 'true' : 'false'}</div>
			<div>{dep}</div>
			<div>{dep.thing}</div>
			<div>{dep.thing + 'stuff'}</div>
			<div>{globalThing}</div>
			<div>{globalThing.thing}</div>
			<div>{globalThing.thing + 'stuff'}</div>
			<div>{signal.value()}</div>
			<div>{signal.value + unknown()}</div>
			<div>{mutable(signal)}</div>
			<div>{signal.value + dep}</div>
		</>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_derived_signals_multiple_children() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, mutable } from '@qwik.dev/core';

import {dep} from './file';

export const App = component$(() => {
	const signal = useSignal(0);
	const store = useStore({});
	return (
		<>
			<div>First text</div>
			<div>First {`text`}</div>
			<div>First {1}</div>
			<div>First {true}</div>
			<div>First {`text${12}`}</div>
			<div>First {typeof `text${12}` === 'string' ? 12 : 43}</div>
			<div>First {signal}</div>
			<div>First {signal.value}</div>
			<div>First {12 + signal.value}</div>
			<div>First {store.address.city.name}</div>
			<div>First {store.address.city.name ? 'true' : 'false'}</div>
			<div>First {dep}</div>
			<div>First {dep.thing}</div>
			<div>First {dep.thing + 'stuff'}</div>
			<div>First {globalThing}</div>
			<div>First {globalThing.thing}</div>
			<div>First {globalThing.thing + 'stuff'}</div>
			<div>First {signal.value()}</div>
			<div>First {signal.value + unknown()}</div>
			<div>First {mutable(signal)}</div>
			<div>First {signal.value + dep}</div>
		</>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_derived_signals_complext_children() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, mutable } from '@qwik.dev/core';

import {dep} from './file';

export const App = component$(() => {
	const signal = useSignal(0);
	const store = useStore({});
	return (
		<>
			<ul id="issue-2800-result">
				{Object.entries(store).map(([key, value]) => (
				<li>
					{key} - {value}
				</li>
				))}
			</ul>
		</>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_derived_signals_cmp() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, mutable } from '@qwik.dev/core';

import {dep} from './file';
import {Cmp} from './cmp';

export const App = component$(() => {
	const signal = useSignal(0);
	const store = useStore({});
	return (
		<Cmp
			staticText="text"
			staticText2={`text`}
			staticNumber={1}
			staticBoolean={true}
			staticExpr={`text${12}`}
			staticExpr2={typeof `text${12}` === 'string' ? 12 : 43}

			signal={signal}
			signalValue={signal.value}
			signalComputedValue={12 + signal.value}

			store={store.address.city.name}
			storeComputed={store.address.city.name ? 'true' : 'false'}

			dep={dep}
			depAccess={dep.thing}
			depComputed={dep.thing + 'stuff'}

			global={globalThing}
			globalAccess={globalThing.thing}
			globalComputed={globalThing.thing + 'stuff'}


			noInline={signal.value()}
			noInline2={signal.value + unknown()}
			noInline3={mutable(signal)}
			noInline4={signal.value + dep}
		/>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn example_issue_33443() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export const Issue3742 = component$(({description = '', other}: any) => {
	const counter = useSignal(0);
	return (
		<div
		title={(description && 'description' in other) ? `Hello ${counter.value}` : `Bye ${counter.value}`}
		>
		Issue3742
		<button onClick$={() => counter.value++}>
			Increment
		</button>
		</div>
	)
	});
	"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}
#[test]
fn example_issue_6920_hoisted_alias_capture() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$(() => {
	const store = useStore({ counter: { count: 1 }, largeData: { data: 'BIG' } });
	const counter = store.counter;
	return <button onClick$={() => counter.count++}>+1</button>;
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}
#[test]
fn example_getter_generation() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore } from '@qwik.dev/core';

export const App = component$(() => {
	const store = useStore({
		count: 0,
		stuff: 0,
		nested: {
			count: 0
		}
	});
	const signal = useSignal(0);
	return (
		<Cmp
			prop={'true' + 1 ? 'true' : ''}
			count={store.count}
			nested={store.nested.count}
			signal={signal}
			store={store.stuff + 12}
			value={signal.formData?.get('username')}
		>
		</Cmp>
	);
});

export const Cmp = component$((props) => {
	return (
		<>
			<p data-value={props.count}>{props.nested.count}</p>
			<p>Value {props.count}<span></span></p>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_qwik_react() {
	test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useLexicalScope, useHostElement, useStore, useTaskQrl, noSerialize, SkipRerender, implicit$FirstArg } from '@qwik.dev/core';
import { jsx, Fragment } from '@qwik.dev/core/jsx-runtime';
import { isBrowser, isServer } from '@qwik.dev/core';

function qwikifyQrl(reactCmpQrl) {
	return /*#__PURE__*/ componentQrl(inlinedQrl((props)=>{
		const [reactCmpQrl] = useLexicalScope();
		const hostElement = useHostElement();
		const store = useStore({});
		let run;
		if (props['client:visible']) run = 'visible';
		else if (props['client:load'] || props['client:only']) run = 'load';
		useTaskQrl(inlinedQrl(async (track)=>{
			const [hostElement, props, reactCmpQrl, store] = useLexicalScope();
			track(props);
			if (isBrowser) {
				if (store.data) store.data.root.render(store.data.client.Main(store.data.cmp, filterProps(props)));
				else {
					const [Cmp, client] = await Promise.all([
						reactCmpQrl.resolve(),
						import('./client-f762f78c.js')
					]);
					let root;
					if (hostElement.childElementCount > 0) root = client.hydrateRoot(hostElement, client.Main(Cmp, filterProps(props), store.event));
					else {
						root = client.createRoot(hostElement);
						root.render(client.Main(Cmp, filterProps(props)));
					}
					store.data = noSerialize({
						client,
						cmp: Cmp,
						root
					});
				}
			}
		}, "qwikifyQrl_component_useWatch_x04JC5xeP1U", [
			hostElement,
			props,
			reactCmpQrl,
			store
		]), {
			run
		});
		if (isServer && !props['client:only']) {
			const jsx$1 = Promise.all([
				reactCmpQrl.resolve(),
				import('./server-9ac6caad.js')
			]).then(([Cmp, server])=>{
				const html = server.render(Cmp, filterProps(props));
				return /*#__PURE__*/ jsx(Host, {
					dangerouslySetInnerHTML: html,
					[_IMMUTABLE]: [
						"dangerouslySetInnerHTML"
					]
				});
			});
			return /*#__PURE__*/ jsx(Fragment, {
				children: jsx$1
			});
		}
		return /*#__PURE__*/ jsx(Host, {
			children: /*#__PURE__*/ jsx(SkipRerender, {})
		});
	}, "qwikifyQrl_component_zH94hIe0Ick", [
		reactCmpQrl
	]), {
		tagName: 'qwik-wrap'
	});
}
const filterProps = (props)=>{
	const obj = {};
	Object.keys(props).forEach((key)=>{
		if (!key.startsWith('client:')) obj[key] = props[key];
	});
	return obj;
};
const qwikify$ = implicit$FirstArg(qwikifyQrl);

async function renderToString(rootNode, opts) {
	const mod = await import('./server-9ac6caad.js');
	const result = await mod.renderToString(rootNode, opts);
	const styles = mod.getGlobalStyleTag(result.html);
	const finalHtml = styles + result.html;
	return {
		...result,
		html: finalHtml
	};
}

export { qwikify$, qwikifyQrl, renderToString };
		"#
		.to_string(),
		filename: "../node_modules/@qwik.dev/react/index.qwik.mjs".to_string(),
		entry_strategy: EntryStrategy::Segment,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_qwik_react_inline() {
	test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useLexicalScope, useHostElement, useStore, useTaskQrl, noSerialize, SkipRerender, implicit$FirstArg } from '@qwik.dev/core';
import { jsx, Fragment } from '@qwik.dev/core/jsx-runtime';
import { isBrowser, isServer } from '@qwik.dev/core';

function qwikifyQrl(reactCmpQrl) {
	return /*#__PURE__*/ componentQrl(inlinedQrl((props)=>{
		const [reactCmpQrl] = useLexicalScope();
		const hostElement = useHostElement();
		const store = useStore({});
		let run;
		if (props['client:visible']) run = 'visible';
		else if (props['client:load'] || props['client:only']) run = 'load';
		useTaskQrl(inlinedQrl(async (track)=>{
			const [hostElement, props, reactCmpQrl, store] = useLexicalScope();
			track(props);
			if (isBrowser) {
				if (store.data) store.data.root.render(store.data.client.Main(store.data.cmp, filterProps(props)));
				else {
					const [Cmp, client] = await Promise.all([
						reactCmpQrl.resolve(),
						import('./client-f762f78c.js')
					]);
					let root;
					if (hostElement.childElementCount > 0) root = client.hydrateRoot(hostElement, client.Main(Cmp, filterProps(props), store.event));
					else {
						root = client.createRoot(hostElement);
						root.render(client.Main(Cmp, filterProps(props)));
					}
					store.data = noSerialize({
						client,
						cmp: Cmp,
						root
					});
				}
			}
		}, "qwikifyQrl_component_useWatch_x04JC5xeP1U", [
			hostElement,
			props,
			reactCmpQrl,
			store
		]), {
			run
		});
		if (isServer && !props['client:only']) {
			const jsx$1 = Promise.all([
				reactCmpQrl.resolve(),
				import('./server-9ac6caad.js')
			]).then(([Cmp, server])=>{
				const html = server.render(Cmp, filterProps(props));
				return /*#__PURE__*/ jsx(Host, {
					dangerouslySetInnerHTML: html,
					[_IMMUTABLE]: [
						"dangerouslySetInnerHTML"
					]
				});
			});
			return /*#__PURE__*/ jsx(Fragment, {
				children: jsx$1
			});
		}
		return /*#__PURE__*/ jsx(Host, {
			children: /*#__PURE__*/ jsx(SkipRerender, {})
		});
	}, "qwikifyQrl_component_zH94hIe0Ick", [
		reactCmpQrl
	]), {
		tagName: 'qwik-wrap'
	});
}
const filterProps = (props)=>{
	const obj = {};
	Object.keys(props).forEach((key)=>{
		if (!key.startsWith('client:')) obj[key] = props[key];
	});
	return obj;
};
const qwikify$ = implicit$FirstArg(qwikifyQrl);

async function renderToString(rootNode, opts) {
	const mod = await import('./server-9ac6caad.js');
	const result = await mod.renderToString(rootNode, opts);
	const styles = mod.getGlobalStyleTag(result.html);
	const finalHtml = styles + result.html;
	return {
		...result,
		html: finalHtml
	};
}

export { qwikify$, qwikifyQrl, renderToString };
		"#
		.to_string(),
		filename: "../node_modules/@qwik.dev/react/index.qwik.mjs".to_string(),
		entry_strategy: EntryStrategy::Inline,
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn example_qwik_router_client() {
	test_input!(TestInput {
		code: include_str!("fixtures/index.qwik.mjs").to_string(),
		filename: "../node_modules/@qwik.dev/router/index.qwik.mjs".to_string(),
		explicit_extensions: true,
		..TestInput::default()
	});
}

#[test]
fn relative_paths() {
	let dep = r#"
import { componentQrl, inlinedQrl, useStore, useLexicalScope } from "@qwik.dev/core";
import { jsx, jsxs } from "@qwik.dev/core/jsx-runtime";
import { state } from './sibling';

const useData = () => {
	return useStore({
		count: 0
	});
}

export const App = /*#__PURE__*/ componentQrl(inlinedQrl(()=>{
	const store = useData();
	return /*#__PURE__*/ jsxs("div", {
		children: [
			/*#__PURE__*/ jsxs("p", {
				children: [
					"Count: ",
					store.count
				]
			}),
			/*#__PURE__*/ jsx("p", {
				children: /*#__PURE__*/ jsx("button", {
					onClick$: inlinedQrl(()=>{
						const [store] = useLexicalScope();
						return store.count++;
					}, "App_component_div_p_button_onClick_8dWUa0cJAr4", [
						store
					]),
					children: "Click"
				})
			})
		]
	});
}, "App_component_AkbU84a8zes"));

"#;
	let code = r#"
import { component$, $ } from '@qwik.dev/core';
import { state } from './sibling';

export const Local = component$(() => {
	return (
		<div>{state}</div>
	)
});
"#;
	let snapshot_inputs = format!(
		"==INPUT ../../node_modules/dep/dist/lib.mjs==\n\n{dep}\n==INPUT components/main.tsx==\n\n{code}"
	);
	let res = transform_modules(TransformModulesOptions {
		src_dir: "/path/to/app/src/thing".into(),
		root_dir: Some("/path/to/app/".into()),
		input: vec![
			TransformModuleInput {
				code: dep.into(),
				path: "../../node_modules/dep/dist/lib.mjs".into(),
				dev_path: None,
			},
			TransformModuleInput {
				code: code.into(),
				path: "components/main.tsx".into(),
				dev_path: None,
			},
		],
		source_maps: true,
		minify: MinifyMode::Simplify,
		explicit_extensions: true,
		mode: EmitMode::Test,
		// filler to maintain line offsets
		entry_strategy: EntryStrategy::Segment,
		transpile_ts: true,
		transpile_jsx: true,
		preserve_filenames: false,
		core_module: None,
		scope: None,
		strip_exports: None,
		strip_ctx_name: None,
		strip_event_handlers: false,
		reg_ctx_name: None,
		is_server: None,
	});
	snapshot_res!(&res, snapshot_inputs);
}
#[test]
fn removed_entry_strategies_are_rejected() {
	for name in ["component", "hook"] {
		let parsed = serde_json::from_str::<EntryStrategy>(&format!("\"{name}\""));
		assert!(parsed.is_err(), "{name}");
	}
}

#[test]
fn consistent_hashes() {
	let code = r#"
import { component$, $ } from '@qwik.dev/core';
import mongo from 'mongodb';

export const Greeter = component$(() => {
	// Double count watch
	useTask$(async () => {
		await mongo.users();
	});
	return (
		<div>
			<div onClick$={() => {}}/>
			<div onClick$={() => {}}/>
			<div onClick$={() => {}}/>
		</div>
	)
});

"#;
	let options = vec![
		(EmitMode::Test, EntryStrategy::Segment, true),
		(EmitMode::Test, EntryStrategy::Single, true),
		// (EmitMode::Test, EntryStrategy::Inline, true),
		(EmitMode::Prod, EntryStrategy::Segment, true),
		(EmitMode::Prod, EntryStrategy::Single, true),
		// (EmitMode::Prod, EntryStrategy::Inline, true),
		(EmitMode::Dev, EntryStrategy::Segment, true),
		(EmitMode::Dev, EntryStrategy::Single, true),
		// (EmitMode::Dev, EntryStrategy::Inline, true),
		(EmitMode::Test, EntryStrategy::Segment, false),
		(EmitMode::Test, EntryStrategy::Single, false),
		// (EmitMode::Test, EntryStrategy::Inline, false),
		(EmitMode::Prod, EntryStrategy::Segment, false),
		(EmitMode::Prod, EntryStrategy::Single, false),
		// (EmitMode::Prod, EntryStrategy::Inline, false),
		(EmitMode::Dev, EntryStrategy::Segment, false),
		(EmitMode::Dev, EntryStrategy::Single, false),
		// (EmitMode::Dev, EntryStrategy::Inline, false),
	];

	let res = transform_modules(TransformModulesOptions {
		src_dir: "./thing".into(),
		input: vec![
			TransformModuleInput {
				code: code.into(),
				path: "main.tsx".into(),
				dev_path: None,
			},
			TransformModuleInput {
				code: code.into(),
				path: "components/main.tsx".into(),
				dev_path: None,
			},
		],
		source_maps: true,
		minify: MinifyMode::Simplify,
		root_dir: None,
		explicit_extensions: true,
		mode: EmitMode::Test,
		// filler to maintain line offsets
		entry_strategy: EntryStrategy::Segment,
		transpile_ts: true,
		transpile_jsx: true,
		preserve_filenames: false,
		scope: None,
		core_module: None,
		reg_ctx_name: None,
		strip_exports: None,
		strip_ctx_name: None,
		strip_event_handlers: false,
		is_server: None,
	});
	let ref_segments: Vec<_> = res
		.unwrap()
		.modules
		.into_iter()
		.flat_map(|module| module.segment)
		.collect();

	for (i, option) in options.into_iter().enumerate() {
		let res = transform_modules(TransformModulesOptions {
			src_dir: "./thing".into(),
			input: vec![
				TransformModuleInput {
					code: code.into(),
					path: "main.tsx".into(),
					dev_path: None,
				},
				TransformModuleInput {
					code: code.into(),
					path: "components/main.tsx".into(),
					dev_path: None,
				},
			],
			root_dir: None,
			source_maps: false,
			minify: MinifyMode::Simplify,
			explicit_extensions: true,
			mode: option.0,
			// filler to maintain line offsets
			entry_strategy: option.1,
			transpile_ts: option.2,
			transpile_jsx: option.2,
			preserve_filenames: false,
			scope: None,
			core_module: None,
			strip_exports: None,
			strip_ctx_name: None,
			strip_event_handlers: false,
			reg_ctx_name: None,
			is_server: None,
		});

		let segments: Vec<_> = res
			.unwrap()
			.modules
			.into_iter()
			.flat_map(|module| module.segment)
			.collect();

		assert_eq!(segments.len(), ref_segments.len());

		for (a, b) in segments.iter().zip(ref_segments.iter()) {
			assert_eq!(
				get_hash(a.name.as_ref()),
				get_hash(b.name.as_ref()),
				"INDEX: {}\n\n{:#?}\n\n{:#?}\n\n{:#?}\n\n{:#?}",
				i,
				a,
				b,
				segments,
				ref_segments
			);
		}
	}
}

#[test]
fn issue_5008() {
	test_input!(TestInput {
		code: r#"
		import { component$, useStore } from "@qwik.dev/core";

		export default component$(() => {
		const store = useStore([{ value: 0 }]);
		return (
			<>
			<button onClick$={() => store[0].value++}>+1</button>
			{store.map(function (v, idx) {
				return <div key={"fn_" + idx}>Function: {v.value}</div>;
			})}
			{store.map((v, idx) => (
				<div key={"arrow_" + idx}>Arrow: {v.value}</div>
			))}
			</>
		);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_of_synchronous_qrl() {
	test_input!(TestInput {
		code: r#"
		import { sync$, component$ } from "@qwik.dev/core";

		export default component$(() => {
		return (
			<>
				<input onClick$={sync$(function(event, target) {
					// comment should be removed
					event.preventDefault();
				})}/>
				<input onClick$={sync$((event, target) => {
					event.preventDefault();
				})}/>
				<input onClick$={sync$((event, target) => event.preventDefault())}/>
			</>
		);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_destructure_args() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from "@qwik.dev/core";

		// the count results in _fnSignal because of the rename
		// would be nice to consider it a prop too
		export default component$(({ message, id, count: c, ...rest }: Record<string, any>) => {
			const renders = useStore({ renders: 0 }, { reactive: false });
			renders.renders++;
			const rerenders = renders.renders + 0;
			return (
				<div id={id}>
					<span {...rest}>
					{message} {c}
					</span>
					<div class="renders">{rerenders}</div>
				</div>
			);
		}
		);
	"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_inline_cmp_block_stmt() {
	test_input!(TestInput {
		code: r#"
		export default ({ data }: { data: any }) => {
          return (
            <div
              data-is-active={data.selectedOutputDetail === 'options'}
              onClick$={() => {
                data.selectedOutputDetail = 'options';
              }}
            />
          );
		};
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_inline_cmp_block_stmt2() {
	test_input!(TestInput {
		code: r#"
		export default (props: { data: any }) => {
		  const { data } = props;
          return (
            <div
              data-is-active={data.selectedOutputDetail === 'options'}
              onClick$={() => {
                data.selectedOutputDetail = 'options';
              }}
            />
          );
		};
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_inline_cmp_expr_stmt() {
	test_input!(TestInput {
		code: r#"
		export default ({ data }: { data: any }) =>
            <div
              data-is-active={data.selectedOutputDetail === 'options'}
              onClick$={() => {
                data.selectedOutputDetail = 'options';
              }}
            />;
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_colon_props() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from "@qwik.dev/core";
		export default component$((props) => {
			const { 'bind:value': bindValue } = props;
			return (
				<>
				{bindValue}
				</>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_colon_props2() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from "@qwik.dev/core";
		export default component$((props) => {
			const { 'bind:value': bindValue } = props;
			const test = useSignal(bindValue);
			return (
				<>
				{test.value}
				</>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn destructure_args_colon_props3() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from "@qwik.dev/core";
		export default component$((props) => {
			const { test, ...rest } = props;
			const test = useSignal(rest['bind:value']);
			return (
				<>
				{test.value}
				</>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

// Regression for #8638: when a helper arrow destructures a parameter and
// reassigns one of those bindings, the props-destructuring pass must refuse
// the rewrite. Pre-fix the param was renamed to `_rawProps` and reads were
// rewritten, but assignment LHSs were left dangling — strict-mode
// `ReferenceError` at runtime (and in some shapes the assignment was
// silently dropped by a downstream simplifier).
//
// Each row exercises a different LHS shape: bare AssignExpr, compound /
// nullish, UpdateExpr, object- and array-destructuring assignment, and
// `for-of` / `for-in` heads (including a nested destructuring pattern).
// The signal is direct: the emitted code must not contain `_rawProps`
// (transform refused) and must still contain the original destructured
// name (helper not dropped).
#[test]
fn destructure_args_helper_reassigns_refuses_transform() {
	let cases: &[(&str, &str, &str)] = &[
		(
			"template_literal",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				if (!ogImage) { ogImage = `fallback-image-url`; }
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
		(
			"string_literal",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				if (!ogImage) { ogImage = "fallback-image-url"; }
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
		(
			"nullish_assign",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				ogImage ??= `fallback-image-url`;
				return { ogImage };
			};
			"#,
		),
		(
			"update_expr",
			"count",
			r#"
			export const bump = ({ count }: { count: number }) => {
				count++;
				return { count };
			};
			"#,
		),
		(
			"object_destructure_assign",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				({ ogImage } = { ogImage: "fallback-image-url" });
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
		(
			"array_destructure_assign",
			"count",
			r#"
			export const bump = ({ count }: { count: number }) => {
				[count] = [42];
				return { count };
			};
			"#,
		),
		(
			"for_of",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				for (ogImage of ["fallback-image-url"]) {}
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
		(
			"for_in",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				for (ogImage in { "fallback-image-url": 1 }) {}
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
		(
			"for_of_destructure",
			"ogImage",
			r#"
			export const buildHead = ({ ogImage }: { ogImage?: string }) => {
				for ({ ogImage } of [{ ogImage: "fallback-image-url" }]) {}
				return { meta: [{ property: "og:image", content: ogImage }] };
			};
			"#,
		),
	];

	for (label, binding, code) in cases {
		let output = test_input!(TestInput {
			code: code.to_string(),
			snapshot: false,
			transpile_ts: true,
			transpile_jsx: true,
			..TestInput::default()
		})
		.unwrap_or_else(|e| panic!("[{}] transform failed: {}", label, e));

		let emitted = &output.modules[0].code;
		assert!(
			!emitted.contains("_rawProps"),
			"[{}] props-destructuring rewrite must be refused on reassignment, but `_rawProps` was injected.\n--- emitted ---\n{}",
			label,
			emitted
		);
		assert!(
			emitted.contains(binding),
			"[{}] expected destructured binding `{}` to be preserved in the emitted code, got:\n{}",
			label,
			binding,
			emitted
		);
	}
}

// Positive control — `for (const it of …)` introduces a fresh inner binding
// that shadows nothing; the refusal guard must NOT over-trigger on for-head
// declarators. Verified by checking that the extracted component body still
// receives the rewrite (`_rawProps.items`).
#[test]
fn destructure_args_inline_cmp_for_of_declarator_no_refusal() {
	let output = test_input!(TestInput {
		code: r#"
		import { component$ } from "@qwik.dev/core";
		export const Cmp = component$(({ items }: { items: string[] }) => {
			const out = [];
			for (const it of items) { out.push(it); }
			return <div>{out.join(",")}</div>;
		});
		"#
		.to_string(),
		snapshot: false,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	})
	.unwrap();

	let entry = output
		.modules
		.iter()
		.find(|m| m.is_entry)
		.expect("expected an entry-point module for the component body");
	assert!(
		entry.code.contains("_rawProps.items"),
		"expected `items` read to be rewritten to `_rawProps.items` in the extracted body, got:\n{}",
		entry.code
	);
}

#[test]
fn should_handle_dangerously_set_inner_html() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from "@qwik.dev/core";
		const Cmp = component$(() => {
			const htmlSignal = useSignal("<h2><span>I'm a signal value!</span></h2>");
			return (
				<div>
					<div>
						<span id="first" dangerouslySetInnerHTML="vanilla HTML here" />
					</div>
					<div>
						<span id="second" dangerouslySetInnerHTML="<h1>I'm an h1!</h1>" class="after" />
					</div>
					<div>
						<span id="third" dangerouslySetInnerHTML={htmlSignal.value} class="after" />
						<button
							onClick$={() =>
								(htmlSignal.value = "<h2><span>I'm a updated signal value!</span></h2>")
							}
						></button>
					</div>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_noop_dev_mode() {
	test_input!(TestInput {
		code: r#"
import { component$, useStore, serverStuff$, $ } from '@qwik.dev/core';

export const App = component$(() => {
	const stuff = useStore();
	serverStuff$(async () => {
		// should be removed but keep scope
		console.log(stuff.count)
	})
	serverStuff$(async () => {
		// should be removed
	})

	return (
		<Cmp>
			<p class="stuff"
				shouldRemove$={() => stuff.count}
				onClick$={() => console.log('warn')}
			>
				Hello Qwik
			</p>
		</Cmp>
	);
});
"#
		.to_string(),
		mode: EmitMode::Dev,
		dev_path: Some("/hello/from/dev/test.tsx".into()),
		transpile_ts: true,
		transpile_jsx: true,
		strip_event_handlers: true,
		strip_ctx_name: Some(vec!["server".into()]),
		..TestInput::default()
	});
}

#[test]
fn lib_mode_fn_signal() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';
		export const Counter = component$(() => {
			const count = useSignal(0);

			return (
				<div>
					<p>Count: {count.value}</p>
					<p>
						<button onClick$={() => count.value++}>Increment</button>
					</p>
				</div>
			);
		});
"#
		.to_string(),
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn ternary_prop() {
	test_input!(TestInput {
		code: r#"
		import { component$, $, useSignal } from '@qwik.dev/core';
		export const Cmp = component$(() => {
			const toggleSig = useSignal(false);

			const handleClick$ = $(() => {
				toggleSig.value = !toggleSig.value;
			});

			return (
				<button onClick$={handleClick$} data-open={toggleSig.value ? true : undefined}>
					Removing data-open re-renders
				</button>
			);
		});
		"#
		.to_string(),
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn transform_qrl_in_regular_prop() {
	test_input!(TestInput {
		code: r#"
		import { component$, $ } from '@qwik.dev/core';
		export const Cmp = component$(() =>
			<Cmp foo={$(() => console.log('hi there'))}>Hello Qwik</Cmp>);
		"#
		.to_string(),
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn impure_template_fns() {
	// Should not mark the template function as static
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from '@qwik.dev/core';
		const useFoo = (count) => {
			const tag = (s) => {
				const value = typeof s === "string" ? s : s[0];
				return `${value}-${count.value}`;
			}
			return tag;
		}

		export default component$(() => {
			const count = useSignal(0);
			const foo = useFoo(count);
			return (
				<>
					<p>{foo("test")}</p>
					<p>{foo`test`}</p>
					<button onClick$={() => count.value++}>Count up</button>
				</>
			);
		});
		"#
		.to_string(),
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn rename_builder_io() {
	test_input!(TestInput {
		code: r#"
		import { $, component$ } from "@builder.io/qwik";
		import { isDev } from "@builder.io/qwik/build";
		import { stuff } from "@builder.io/qwik-city";
		import { moreStuff } from "@builder.io/qwik-city/more/here";
		import { qwikify$ } from "@builder.io/qwik-react";
		import sdk from "@builder.io/sdk";

		export const Foo = qwikify$(MyReactComponent);

		export const Bar = $("a thing");

		export const App = component$(() => {
			sdk.hello();
			if (isDev) {
				stuff()
			} else {
				moreStuff()
			}
			return "hi";
		});
		"#
		.to_string(),
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn example_component_with_event_listeners_inside_loop() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStore, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
      const cart = useStore<string[]>([]);
      const results = useSignal(['foo']);
      function loopArrowFn(results: string[]) {
        return results.map((item) => (
          <span
            onClick$={() => {
              cart.push(item);
            }}
          >
            {item}
          </span>
        ));
      }
      function loopForI(results: string[]) {
        const items = [];
        for (let i = 0; i < results.length; i++) {
          items.push(
            <span
              onClick$={() => {
                cart.push(results[i]);
              }}
            >
              {results[i]}
            </span>
          );
        }
        return items;
      }
      function loopForOf(results: string[]) {
        const items = [];
        for (const item of results) {
          items.push(
            <span
              onClick$={() => {
                cart.push(item);
              }}
            >
              {item}
            </span>
          );
        }
        return items;
      }
      function loopForIn(results: string[]) {
        const items = [];
        for (const key in results) {
          items.push(
            <span
              onClick$={() => {
                cart.push(results[key]);
              }}
            >
              {results[key]}
            </span>
          );
        }
        return items;
      }
      function loopWhile(results: string[]) {
        const items = [];
        let i = 0;
        while (i < results.length) {
          items.push(
            <span
              onClick$={() => {
                cart.push(results[i]);
              }}
            >
              {results[i]}
            </span>
          );
          i++;
        }
        return items;
      }
      return (
        <div>
          {results.value.map((item) => (
            <button
              id="second"
              onClick$={() => {
                cart.push(item);
              }}
            >
              {item}
            </button>
          ))}
          {loopArrowFn(results.value)}
          {loopForI(results.value)}
          {loopForOf(results.value)}
          {loopForIn(results.value)}
          {loopWhile(results.value)}
        </div>
      );
    });
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_inner_inline_component_prop() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useStore, useSignal } from '@qwik.dev/core';
export default component$((props: { id: number }) => {
      const renders = useStore(
        {
          count: 0,
        },
        { reactive: false }
      );
      renders.count++;
      const rerenders = renders.count + 0;
      const Id = (props: any) => <div>Id: {props.id}</div>;
      return (
        <>
          <Id id={props.id} />
          {rerenders}
        </>
      );
    });
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_prop_from_destructured_array() {
	test_input!(TestInput {
		code: r#"
		import { component$, useStore, useTask$ } from '@qwik.dev/core';
		import { useForm, useForm2 } from './some-file.ts';

		export const Input = component$<{error: string, error2: string, error3: string}>(
			(props) => {
				useTask$(({ track }) => {
					track(() => props.error);
					track(() => props.error2);
					track(() => props.error3);
				});

				return (
					<>
					</>
				);
			}
		);

		export default component$(() => {
			const [store, math] = [useStore({errors: {}}), Math.random()];
			const [[store2]] = [[useStore({errors: {}})]];
			const { store3, math4 } = { store3: useStore({errors: {}}), math4: Math.random() };
			const math2 = [Math.random()];
			const { math3 } = { math3: Math.random() };
			const [store4] = useForm();
			const {store5} = useForm2();

			return (
				<div>
					<button onClick$={() => {
						store.errors.test = store.errors.test ? undefined : 'ERROR TEST';
					}}>click</button>
					<Input 
						error={store.errors.test}
						error2={store2.errors.test}
						error3={store3.errors.test}
						error4={store4.errors.test}
						error5={store5.errors.test}
						math={math}
						math2={math2}
						math3={math3}
						math4={math4}
					/>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_render_local_component_props_var() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';
import { Child } from './child';

export default component$((props: { label: string }) => {
	const items = useSignal<string[]>([]);
	const visible = items.value.slice(0, 5);
	const state = { open: items.value.length > 0 };
	return (
		<Child
			renderLocal={visible.length > 0}
			renderLocalMember={state.open}
			signal={items.value.length > 0}
			param={props.label}
		/>
	);
});
"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_object_with_fn_signal() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export default component$((props) => {
	// not destructure it so it is a var prop
	const item = props.something.count;
	return (
		<>
			<div data-no-wrap={item ? item * 2 : null} data-wrap={props.myobj.id + "test"}></div>
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_mark_props_as_var_props_for_inner_cmp() {
	test_input!(TestInput {
		code: r#"
import { component$, useResource$, Resource } from "@qwik.dev/core";
import { type ModelProps } from "./modelMenu";
import { serverImg } from "~/routes/(authenticated)/layout";

export const Image = component$((props) => {
  return (
    <>
      <img src={`${props.src}`} />
    </>
  );
});

export const ModelImg = component$<ModelProps>((props) => {
  const imgLoc = useResource$(async ({ track }) => {
    track(() => props.store.model);
    return await serverImg('some.png');
  });
  return (
    <>
      <Resource
        value={imgLoc}
        onRejected={() => <p>error ...</p>}
        onResolved={(res) =>
          res && (
            <>
              <Image
                src={res}
              />
            </>
          )
        }
      />
    </>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_wrap_fn() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";
import { A } from "./componentA";

export const Cmp = component$(() => {
	const currentStep = useSignal('STEP_1');
	const currentType = useSignal<'NEXT' | 'PREVIOUS'>('PREVIOUS');

	const getStep = (step: string, type: 'NEXT' | 'PREVIOUS') => {
		return step === 'STEP_1' ? 'STEP_2' : 'STEP_1';
	};

	return (
		<>
			<button onClick$={() => (currentType.value = 'NEXT')}>CLICK</button>
			<A href={getStep(currentStep.value, currentType.value)} />
		</>
	);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn issue_7216_add_test() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@builder.io/qwik';
export default component$((props) => {
  return (<p 
		onHi$={() => 'hi'} 
		{...props.foo} 
		onHello$={props.helloHandler$} 
		{...props.rest} 
		onVar$={props.onVarHandler$} 
		onConst$={() => 'const'} 
		asd={"1"}
	/>);
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_store_expression() {
	test_input!(TestInput {
		code: r#"
		import { component$, useStore } from '@qwik.dev/core';

		export default component$(() => {
			const panelStore = useStore(() => ({
				active: 'Input',
				list: PANELS,
			}));

			return (
				<div
					stuff={panelStore.active ? 'yes' : 'no'}
					class={{
						'too-long-to-wrap': true,
						'examples-panel-input': panelStore.active === 'Input',
						'examples-panel-output': panelStore.active === 'Output',
						'examples-panel-console': panelStore.active === 'Console',
					}}
				/>
			);
		});
		export const PANELS: ActivePanel[] = ['Examples', 'Input', 'Output', 'Console'];
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_wrap_var_template_string() {
	test_input!(TestInput {
		code: r#"
		import { component$, useComputed$ } from '@qwik.dev/core';
		import { inlineTranslate } from 'translate-lib';

		export default component$(() => {
			const t = inlineTranslate();

			const productTitle = useComputed$(() => {
				return 'Test title';
			});

			return (
				<img 
					attr={t('home.imageAlt.founded-product:')}
					alt={`${t('home.imageAlt.founded-product:')} ${productTitle.value}`} />
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_type_asserted_variables_in_template() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from '@qwik.dev/core';

		export default component$(() => {
			const count = useSignal(0);
			return (
				<div>
					{(count as any).value}
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_wrap_logical_expression_in_template() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from '@qwik.dev/core';

		export default component$(() => {
			const count = useSignal(0);
			const count2 = useSignal(0);
			return (
				<div>
					{(count || count2).value}
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_wrap_ternary_function_operator_with_fn() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal } from '@qwik.dev/core';


		export default component$(() => {
		const toggle = useSignal(true);
		const t = (key: string) => key;
		return (
			<button
				type="button"
				title={
				toggle.value !== ''
					? t('app.message.exists@@there is a message for you')
					: t('app.message.not_exists@@click to get a message!')
				}
			></button>
		);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props) => {
			return (
				<div {...props}></div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props_with_additional_prop() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props) => {
			return (
				<div {...props} test="test"></div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props_with_additional_prop2() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props) => {
			return (
				<div test="test" {...props}></div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props_with_additional_prop3() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';
		import { Foo } from './foo';

		export default component$((props) => {
			return (
				<Foo s={Math.random()} {...props} hello {...globalThis.nothing} />
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props_with_additional_prop4() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props: any) => {
			return <button {...props} onClick$={() => props.onClick$()}></button>;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_spread_props_with_additional_prop5() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		function Hola(props: any) {
			return <div {...props}></div>;
		}

		export default component$(() => {
		return <Hola>
			<div>1</div>
			<div>2</div>
		</Hola>;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_split_member_expression_spreads() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';
		import { Item } from './item';

		export default component$((props: any) => {
			return (
				<>
					<Item {...props.a} />
					<Item {...props.a} title="x" />
					<div {...props.a} />
					<div {...props.a} title="x" />
					<div title="x" {...props.a} />
				</>
			);
		});

		export const Destructured = component$(({ a }: any) => <div {...a} />);
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_split_props_with_key_after_spread() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';
		import { Item } from './item';

		export default component$((props: any) => {
			return (
				<>
					<Item {...props.a} key="children">child</Item>
					<Item {...props.a} {...props.b} key="spreads" />
					<div title="x" {...props.a} key="attribute" />
					<Item {...props.a} key="between" {...props.b} />
				</>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_generate_conflicting_props_identifiers() {
	test_input!(TestInput {
		code: r#"
		import { component$, useComputed$, useTask$ } from '@qwik.dev/core'

		export default component$(({ color, ...props }) => {
		useComputed$(() => color)

		useTask$(() => {
			props.checked
		})

		return 'hi'
		})
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		// important to use hoist entry strategy to test this case
		// only in hoist mode there was an issue with conflicting props identifiers
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
}

#[test]
fn should_convert_rest_props() {
	test_input!(TestInput {
		code: r#"
		import { component$, useTask$ } from '@qwik.dev/core'

		export default component$<any>(({ ...props }) => {
		useTask$(() => {
			props.checked
		})

		return 'hi'
		})
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_merge_attributes_with_spread_props() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props) => {
			return <div {...props} class={[props.class, 'component']} />;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_merge_attributes_with_spread_props_before_and_after() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		export default component$((props) => {
			return <div {...props} class={[props.class, 'component']} {...props} />;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_move_over_side_effects() {
	test_input!(TestInput {
		code: r#"
		export const $promoteToRoot$ = (ref: SeenRef) => {
			const path = $getObjectPath$(ref) as string;
			// should stay before the push
			const idx = roots.length;
			roots.push(new BackRef(path));
			ref.$parent$ = null;
			ref.$index$ = idx;
			return idx;
		};
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_ignore_null_inlined_qrl() {
	test_input!(TestInput {
		code: r#"
		import { inlinedQrl } from '@qwik.dev/core';

		const foo = inlinedQrl(null, 'some_hash');
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn hoisted_fn_signal_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App = component$(() => {
  const data = { value: [
    { value: { id: 1, selected: { value: true } } },
    { value: { id: 2, selected: { value: false } } },
    { value: { id: 3, selected: { value: true } } }
  ]};
  
  return (
    <table>
      {data.value.map((row) => {
        return (
          <tr
            key={row.value.id}
            class={row.value.selected.value ? "danger" : ""}
          >
            <td>{row.value.id}</td>
          </tr>
        );
      })}
    </table>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_convert_jsx_events() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		const ManyEventsComponent = component$(() => {
			return (
				<div>
					<button
						onClick$={() => {}}
						onDblClick$={() => {}}
					>
						click
					</button>
					<button
						onClick$={() => {}}
						onBlur$={() => {}}
						on-anotherCustom$={() => {}}
						document:onFocus$={() => {}}
						window:onClick$={() => {}}
					>
						click
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_convert_passive_jsx_events() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		const PassiveEventsComponent = component$(() => {
			return (
				<div>
					<button passive:click onClick$={() => {}}>
						click
					</button>
					<button passive:scroll passive:touchstart window:onScroll$={() => {}} document:onTouchStart$={() => {}}>
						scroll
					</button>
					<button passive:mouseover>
						noop
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_ignore_passive_jsx_events_without_handlers() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		const PassiveOnlyComponent = component$(() => {
			return (
				<div>
					<button passive:click>
						click
					</button>
					<button passive:scroll passive:touchstart>
						scroll
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_ignore_preventdefault_with_passive() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		const PassiveOnlyComponent = component$(() => {
			return (
				<div>
					<button passive:click preventdefault:click onClick$={() => {}}>
						click
					</button>
					<button passive:scroll preventdefault:click preventdefault:scroll onClick$={() => {}} onScroll$={() => {}}>
						click
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_disable_passive_warning_with_qwik_disable_next_line() {
	test_input!(TestInput {
		code: r#"
		import { component$, sync$ } from '@qwik.dev/core';

		const PassiveOnlyComponent = component$(() => {
			return (
				<div>
					<button onClick$={sync$((event) => {
						// keep me
						event.preventDefault();
					})}>
						click
					</button>
					{/* @qwik-disable-next-line preventdefault-passive-check */}
					<button passive:click preventdefault:click onClick$={() => {}}>
						click
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_only_disable_the_next_line() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from '@qwik.dev/core';

		const PassiveOnlyComponent = component$(() => {
			return (
				<div>
					{/* @qwik-disable-next-line preventdefault-passive-check */}
					<button passive:click preventdefault:click onClick$={() => {}}>
						click
					</button>
					<button passive:click preventdefault:click onClick$={() => {}}>
						click
					</button>
				</div>
			);
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_disable_multiple_rules_from_single_directive() {
	test_input!(TestInput {
		code: r#"
		import { component$, useTask$ } from '@qwik.dev/core';

		export const useMemo$ = (qrl) => {
			useTask$(qrl);
		};

		export const App = component$(() => {
			/* @qwik-disable-next-line C05, preventdefault-passive-check */
			useMemo$(() => <button passive:click preventdefault:click onClick$={() => {}}>click</button>);
			return <div />;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_event_names_without_jsx_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import mongo from 'mongodb';

export const Greeter = component$(() => {
	// Double count watch
	useTask$(async () => {
		await mongo.users();
	});
	return (
		<div>
			<div onClick$={() => {}}/>
			<div onClick$={() => {}}/>
			<div onClick$={() => {}}/>
		</div>
	)
});

"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,
		..TestInput::default()
	});
}

#[test]
fn should_transform_passive_event_names_without_jsx_transpile() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Greeter = component$(() => {
	return (
		<div>
			<div passive:click onClick$={() => {}}/>
			<div passive:scroll window:onScroll$={() => {}}/>
			<div passive:touchstart document:onTouchStart$={() => {}}/>
			<div passive:mouseover/>
		</div>
	)
});

"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,
		..TestInput::default()
	});
}

#[test]
fn should_not_transform_events_on_non_elements() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { CustomComponent } from './custom-component';
import { AnotherComponent } from './another-component';

export const Greeter = component$(() => {
	return (
		<div>
			<CustomComponent onClick$={() => {}}/>
			{array.map(item => (
				<AnotherComponent onClick$={() => {}}/>
			))}
		</div>
	)
});

"#
		.to_string(),
		transpile_ts: false,
		transpile_jsx: false,
		..TestInput::default()
	});
}

#[test]
fn should_merge_bind_value_and_on_input() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$(() => {
  const localValue = useSignal("");

  return (
    <input
      onInput$={() => {
        console.log("test");
      }}
      bind:value={localValue}
    />
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_merge_bind_checked_and_on_input() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$(() => {
  const localValue = useSignal(false);

  return (
    <input
      onInput$={() => {
        console.log("test");
      }}
      bind:checked={localValue}
    />
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_single_qrl() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal, Signal } from '@qwik.dev/core';
export const App = component$(() => {
	const data = useSignal<Signal<any>[]>([]);
	const selectedItem = useSignal<any | null>(null);
    return (
        <div>
          {data.value.map((row) => (
              <tr
                key={untrack(() => row.value.id)}
                class={row.value.selected.value ? "danger" : ""}
              >
                <td class="col-md-1">{row.value.id}</td>
                <td class="col-md-4">
                  <a
                    onClick$={() => {
                      if (selectedItem.value) {
                        selectedItem.value.selected.value = false;
                      }
                      selectedItem.value = row.value;
                      row.value.selected.value = true;
                    }}
                  >
                    {row.value.label.value}
                  </a>
                </td>
                <td class="col-md-1">
                  <a
                    onClick$={() => {
                      const dataValue = untrack(() => data.value);
                      data.value = dataValue.toSpliced(
                        dataValue.findIndex((d) => d.value.id === row.value.id),
                        1,
                      );
                    }}
                  >
                    <span aria-hidden="true">x</span>
                  </a>
                </td>
                <td class="col-md-6" />
              </tr>
          ))}
        </div>
      );
    });
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_single_qrl_2() {
	test_input!(TestInput {
		code: r#"
	  import { component$, useStore, useSignal } from '@qwik.dev/core';
      const Parent = component$(() => {
      const cart = useStore<Cart>([]);
      const results = useSignal(['foo', 'bar']);

      return (
        <div>
          <button id="first" onClick$={() => (results.value = ['item1', 'item2'])}></button>

          {results.value.map((item, key) => (
            <button
              id={'second-' + key}
              onClick$={() => {
                cart.push(item);
              }}
            >
              {item}
            </button>
          ))}
          <ul>
            {cart.map((item) => (
              <li>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    });
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_single_qrl_with_index() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal, Signal } from '@qwik.dev/core';
export const App = component$(() => {
	const data = useSignal<Signal<any>[]>([]);
	const selectedItem = useSignal<any | null>(null);
	const clickedIndex = useSignal<number | null>(null);
    return (
        <div>
          {data.value.map((row, idx) => (
              <tr
                key={untrack(() => row.value.id)}
                class={row.value.selected.value ? "danger" : ""}
              >
                <td class="col-md-1">{row.value.id}</td>
                <td class="col-md-4">
                  <a
                    onClick$={() => {
                      if (selectedItem.value) {
                        selectedItem.value.selected.value = false;
                      }
                      selectedItem.value = row.value;
                      row.value.selected.value = true;
					  clickedIndex.value = idx;
                    }}
                  >
                    {row.value.label.value}
                  </a>
                </td>
                <td class="col-md-1">
                  <a
                    onClick$={() => {
                      const dataValue = untrack(() => data.value);
                      data.value = dataValue.toSpliced(
                        dataValue.findIndex((d) => d.value.id === row.value.id),
                        1,
                      );
                    }}
                  >
                    <span aria-hidden="true">x</span>
                  </a>
                </td>
                <td class="col-md-6" />
              </tr>
          ))}
        </div>
      );
    });
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_multiple_qrls_with_item_and_index() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const loop: string[] = ['abcd', 'xyz'];
  return (
    <div>
      {loop.map((item, index) => {
        return <div onClick$={() => console.log(item)} onHover$={() => console.log(index)}>{item}</div>
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_multiple_qrls_with_item_and_index_and_capture_ref() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const foo = useSignal('hi');
  const bar = useSignal('ho');
  const loop: string[] = ['abcd', 'xyz'];
  return (
    <div>
      {loop.map((item, index) => {
        return <div onClick$={() => console.log(item, foo.value)} onHover$={() => console.log(bar.value, index)}>{item}</div>
      })}
    </div>
  );
});

"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_extract_single_qrl_with_nested_components() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal, Signal } from '@qwik.dev/core';
const Foo = component$(() => {
  const data = useSignal<Signal<any>[]>([]);
  const Inner = component$((props) => {
    const data = props.data
    return <div>{data.value.map(item => <p onClick$={() => console.log(item.value.id)}>{item.value.id}</p>)}</div>
  })
  return <Inner data={data} />
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_component_with_normal_function() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal, Signal } from '@qwik.dev/core';
const Foo = component$(function() {
  const data = useSignal<Signal<any>[]>([]);
  const Inner = component$(function(props) {
    const data = props.data
    return <div>{data.value.map(item => <p onClick$={() => console.log(item.value.id)}>{item.value.id}</p>)}</div>
  })
  return <Inner data={data} />
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_nested_loops() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal, Signal } from '@qwik.dev/core';
const Foo = component$(function() {
  const data = useSignal<Signal<any>[]>([]);
  const data2 = useSignal<Signal<any>[]>([]);
  return <div>
	{data.value.map(row => (
	  <div onClick$={() => console.log(row.value.id)}>
		{data2.value.map(item => (
		  <p onClick$={() => console.log(row.value.id, item.value.id)}>{row.value.id}-{item.value.id}</p>
		))}
	  </div>
	))}
  </div>;
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_multiple_event_handlers() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal, Signal } from '@qwik.dev/core';
const Foo = component$(function() {
  const data = useSignal<Signal<any>[]>([]);
  return <div>
	{data.value.map(row => (
	  <div onClick$={() => console.log(row.value.id)} onMouseOver$={() => console.log('over' + row.value.id)}>
		<p onClick$={() => console.log('inner' + row.value.id)}>{item.value.id}</p>
	  </div>
	))}
  </div>;
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_multiple_event_handlers_case2() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal, Signal } from '@qwik.dev/core';
const Foo = component$(function() {
  const data = useSignal<Signal<any>[]>([]);
  return <div>
	{data.value.map((row, idx) => (
	  <div onClick$={() => console.log(row.value.id, idx)} onMouseOver$={() => console.log('over' + row.value.id)}>
		<p onClick$={() => console.log('inner' + row.value.id)}>{item.value.id}</p>
	  </div>
	))}
  </div>;
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_merge_on_input_and_bind_value() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$(() => {
  const localValue = useSignal("");

  return (
    <input
      bind:value={localValue}
      onInput$={() => {
        console.log("test");
      }}
    />
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_merge_on_input_and_bind_checked() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$(() => {
  const localValue = useSignal(false);

  return (
    <input
      bind:checked={localValue}
      onInput$={() => {
        console.log("test");
      }}
    />
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_qrls_in_ternary_expression() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$(() => {
	const enabled = useSignal(false);
	const input = useSignal("");

  return (
     <input
		id="input"
		onInput$={
		enabled.value
			? $((ev, el) => {
				input.value = el.value;
			})
			: undefined
		}
		onFocus$={() => {
			enabled.value = true;
		}}
	/>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_transform_bind_value_in_var_props_for_jsx_split() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$((props) => {
	const input = useSignal("");

  return (
		<>
			{/* var props */}
			<input
				bind:value={input}
				{...props}
			/>
			{/* const props */}
			<input
				{...props}
				bind:value={input}
			/>
		</>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_transform_bind_checked_in_var_props_for_jsx_split() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from "@qwik.dev/core";

export const FieldInput = component$((props) => {
	const input = useSignal(true);

  return (
		<>
			{/* var props */}
			<input
				bind:checked={input}
				{...props}
			/>
			{/* const props */}
			<input
				{...props}
				bind:checked={input}
			/>
		</>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_bind_value_to_var_props() {
	test_input!(TestInput {
		code: r#"
import { $, component$, useSignal } from "@qwik.dev/core";
import { destructureBindings } from "./destructure-bindings";

export const FieldInput = component$(
  (props) => {
    const initialValues = { value: undefined as string | undefined };
    const rest = destructureBindings(props, initialValues);

    return (
      <input
        {...rest}
        bind:value={finalValue}
		onClick$={() => {
			console.log('clicked');
		}}
      />
    );
  }
);
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_props_related_to_iteration_variables_to_var_props() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from "@qwik.dev/core";
import { TestComponent } from "./testComponent";

export const Child = component$(() => {
  const propCounterWithNested = useSignal(() => {
  return {
      data: [
        { attributeInArray: { counter: globalThis.propsCounter++ } },
        { attributeInArray: { counter: globalThis.propsCounter } },
      ],
    };
  })
  return (
    <div>
        {propCounterWithNested.value.data.map((item, index) => {
          return (
            <TestComponent
              counter={item.attributeInArray.counter}
              logString="Nested read through array"
              key={index}
            />
          );
        })}
    </div>
  );
})
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_component_jsx_split_with_bind() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'input'
  const sig = useSignal(0)
  return (
    <div>
      <Cmp bind:value={sig} />
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_dynamic_tag_jsx_split_with_event_handlers() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a'
  return (
    <div>
      <Cmp onClick$={() => console.log('clicked')} />
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_dynamic_tag_jsx_split_with_shorthand_event_prop() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { jsx } from '@qwik.dev/core/jsx-runtime';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a';
  const onClick$ = $(() => console.log('clicked'));
  return jsx(Cmp, { onClick$ });
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_dynamic_tag_jsx_split_with_lowercase_event_props() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a'
  return (
    <div>
      <Cmp onclick$={() => console.log('clicked')} />
      <Cmp window:onresize$={() => console.log('resized')} />
      <Cmp document:onscroll$={() => console.log('scrolled')} />
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_dynamic_tag_jsx_split_with_computed_event_prop() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { jsx } from '@qwik.dev/core/jsx-runtime';
import { Child } from './child';

export default component$((props: { eventName: string }) => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a';
  const handler = $(() => console.log('clicked'));
  return jsx('div', {
    children: [
      jsx(Cmp, { [props.eventName]: handler }),
      jsx(Cmp, { ['onClick$']: handler }),
      jsx(Cmp, { ['title']: 'static' }),
      jsx(Child, { [props.eventName]: handler }),
    ],
  });
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_treat_computed_string_event_key_like_plain_key_on_dynamic_tag() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { jsx } from '@qwik.dev/core/jsx-runtime';
import { Child } from './child';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a';
  const handler = $(() => console.log('clicked'));
  return jsx('div', {
    children: [
      jsx(Cmp, { onClick$: handler }),
      jsx(Cmp, { ['onClick$']: handler }),
      jsx(Cmp, { ['onInput$']: () => console.log('input') }),
      jsx(Cmp, { ['window:onScroll$']: () => console.log('scrolled') }),
      jsx(Child, { ['onClick$']: handler }),
    ],
  });
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_treat_computed_string_event_key_with_comment_like_plain_key() {
	test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';
import { jsx } from '@qwik.dev/core/jsx-runtime';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a';
  const handler = $(() => console.log('clicked'));
  return jsx('div', {
    children: [
      jsx(Cmp, { ['onClick$' /* ] */]: handler }),
      jsx(Cmp, { [/* [ */ 'onBlur$']: () => console.log('blur') }),
    ],
  });
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_passive_directive_on_dynamic_tag_jsx_split() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'div' : 'section'
  return (
    <div>
      <Cmp passive:wheel onWheel$={() => console.log('wheel')} />
      <Cmp passive:touchstart preventdefault:touchstart onTouchStart$={() => console.log('touch')} />
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_make_dynamic_tag_jsx_split_with_strip_event_handlers() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const Cmp = Math.random() >= 0.5 ? 'button' : 'a'
  return (
    <div>
      <button onClick$={() => console.log('stripped')} />
      <Cmp onClick$={() => console.log('clicked')} />
    </div>
  );
});
"#
		.to_string(),
		strip_event_handlers: true,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_block_scoped_variables_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b'])
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i+1;
        return <div onClick$={() => console.log(index)}>{val}</div>
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_multiple_block_scoped_variables_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b'])
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i+1;
		const value = val.toUpperCase();
        return <div onClick$={() => console.log(value, index)}>{val}</div>
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_block_scoped_variables_and_item_index_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b'])
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i+1;
        return <div onClick$={() => console.log(val, i, index)}>{val}</div>
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_multiple_block_scoped_variables_and_item_index_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b'])
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i+1;
		const value = val.toUpperCase();
        return <div onClick$={() => console.log(value, index, val, i)}>{val}</div>
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_two_handlers_capturing_different_block_scope_in_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b'])
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i + 1;
        const label = val.toUpperCase();
        return (
          <div>
            <button onClick$={() => console.log(index)}>{val}</button>
            <span onKeyDown$={() => console.log(label)}>{label}</span>
          </div>
        )
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_handlers_capturing_cross_scope_in_nested_loops() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const matrix = useSignal([['a', 'b'], ['c', 'd']]);
  return (
    <div>
      {matrix.value.map((row, i) => {
        const rowIndex = i + 1;
        return (
          <div key={i}>
            {row.map((cell, j) => {
              const cellIndex = j + 1;
              const cellKey = rowIndex + '-' + cellIndex;
              return (
                <span key={j}>
                  <button onClick$={() => console.log(rowIndex, cellIndex)}>{cell}</button>
                  <span onKeyDown$={() => console.log(cellKey, i, j)}>{cellKey}</span>
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_nested_loop_handlers_in_expression_bodied_component() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Facets = component$((props) => (
  <div>
    {props.facets.map((facet) => (
      <div key={facet.slug}>
        {facet.items.map((item) => (
          <input key={item.slug} onChange$={() => props.toggle$(facet.slug, item.slug)} />
        ))}
      </div>
    ))}
  </div>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_nested_loop_handlers_in_paren_less_callbacks() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Facets = component$((props) => <div>{props.facets.map((facet) => <div>{facet.items.map((item) => <input onChange$={() => props.toggle$(facet.slug, item.slug)} />)}</div>)}</div>);

export const Groups = component$((props) => {
  return <div>{props.groups.map((group) => <div>{group.items.map((item) => <input onChange$={() => props.toggle$(group.slug, item.slug)} />)}</div>)}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_single_loop_handler_in_expression_bodied_component() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const List = component$((props) => (
  <ul>
    {props.items.map((item) => (
      <li key={item.id} onClick$={() => props.select$(item.id)} />
    ))}
  </ul>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_after_capture_reassignment() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const List = component$((props) => {
  let prefix = props.prefix;
  prefix = `${prefix}!`;
  return (
    <ul>
      {props.items.map((item) => (
        <li key={item.id} onClick$={() => props.select$(prefix, item.id)} />
      ))}
    </ul>
  );
});

export const Groups = component$((props) => (
  <div>
    {props.groups.map((group) => {
      let label = group.label;
      label = label.toUpperCase();
      return group.items.map((item) => (
        <button key={item.id} onClick$={() => props.select$(label, item.id)} />
      ));
    })}
  </div>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_assigned_to_const_before_use() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const List = component$((props) => {
  const rows = props.items.map((item) => (
    <li key={item.id} onClick$={() => props.select$(item.id)} />
  ));
  const title = props.title.toUpperCase();
  return (
    <ul title={title}>
      {rows}
    </ul>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_in_function_declared_after_return() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const List = component$((props) => {
  return <ul>{renderRows()}</ul>;

  function renderRows() {
    return props.items.map((item) => (
      <li key={item.id} onClick$={() => props.select$(item.id)} />
    ));
  }
});

export const Table = component$((props) => {
  return <table><Rows /></table>;

  function Rows() {
    return props.rows.map((row) => (
      <tr key={row.id} onClick$={() => props.select$(row.id)} />
    ));
  }
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_same_element_one_handler_with_captures_one_without() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b']);
  return (
    <div>
      {arr.value.map((val, i) => {
        const index = i + 1;
        return (
          <div
            onClick$={() => console.log(index)}
            onKeyDown$={() => console.log('no capture')}
          >
            {val}
          </div>
        );
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_capture_free_sync_handler_direct_when_sibling_moves_captures() {
	test_input!(TestInput {
		code: r#"
import { component$, sync$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const count = useSignal(0);
  return (
    <script
      document:onQInit$={sync$(() => console.log('init'))}
      document:onClick$={() => count.value++}
    />
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_nested_loops_handler_captures_only_inner_scope() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const matrix = useSignal([['a', 'b'], ['c', 'd']]);
  return (
    <div>
      {matrix.value.map((row, i) => (
        <div key={i}>
          {row.map((cell, j) => {
            const cellKey = cell + '-' + j;
            return (
              <span key={j}>
                <button onClick$={() => console.log(cellKey)}>{cell}</button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_three_nested_loops_handler_captures_outer_only() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const data = useSignal([
    [['a', 'b'], ['c', 'd']],
    [['e', 'f'], ['g', 'h']],
  ]);
  return (
    <div>
      {data.value.map((plane, pi) => {
        const planeId = 'p' + pi;
        return (
          <div key={pi}>
            {plane.map((row, ri) => (
              <div key={ri}>
                {row.map((cell, ci) => (
                  <button key={ci} onClick$={() => console.log(planeId)}>
                    {cell}
                  </button>
                ))}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_handler_in_for_of_loop() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b']);
  const items = [];
  for (const val of arr.value) {
    items.push(
      <div onClick$={() => console.log(val)}>{val}</div>
    );
  }
  return <div>{items}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_multiple_handler_with_different_captures() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const arr = useSignal(['a', 'b']);
  return (
    <div>
      {arr.value.map((val, i) => {
        const plusOne = i + 1;
        const plusTwo = i + 2;
        const double = i * 2;
        return (
          <div
            onClick$={() => console.log(plusOne, double)}
            onKeyDown$={() => console.log(plusTwo, double)}
          >
            {val}
          </div>
        );
      })}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

fn get_hash(name: &str) -> String {
	name.split('_').last().unwrap().into()
}

fn get_segment_hash_by_ctx_name(output: &TransformOutput, ctx_name: &str) -> String {
	let hashes: Vec<_> = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.filter(|segment| segment.ctx_name.as_ref() == ctx_name)
		.map(|segment| get_hash(segment.name.as_ref()))
		.collect();
	assert_eq!(
		hashes.len(),
		1,
		"Expected exactly one segment for {}, got {:?}",
		ctx_name,
		hashes
	);
	hashes[0].clone()
}

fn get_segment_name_by_ctx_name(output: &TransformOutput, ctx_name: &str) -> String {
	let names: Vec<_> = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.filter(|segment| segment.ctx_name.as_ref() == ctx_name)
		.map(|segment| segment.name.to_string())
		.collect();
	assert_eq!(
		names.len(),
		1,
		"Expected exactly one segment for {}, got {:?}",
		ctx_name,
		names
	);
	names[0].clone()
}

struct TestInput {
	pub code: String,
	pub filename: String,
	pub dev_path: Option<String>,
	pub src_dir: String,
	pub root_dir: Option<String>,
	pub entry_strategy: EntryStrategy,
	pub minify: MinifyMode,
	pub transpile_ts: bool,
	pub transpile_jsx: bool,
	pub preserve_filenames: bool,
	pub explicit_extensions: bool,
	pub snapshot: bool,
	pub mode: EmitMode,
	pub core_module: Option<String>,
	pub scope: Option<String>,
	pub strip_exports: Option<Vec<String>>,
	pub reg_ctx_name: Option<Vec<String>>,
	pub strip_ctx_name: Option<Vec<String>>,
	pub strip_event_handlers: bool,
	pub is_server: Option<bool>,
}

#[test]
fn example_segment_variable_migration() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

// This helper is only used by App component, so it should be migrated to its segment
const helperFn = (msg) => {
	console.log('Helper: ' + msg);
	return msg.toUpperCase();
};

// This shared variable is used by multiple segments, so it should stay at root
const SHARED_CONFIG = { value: 42 };

// This is an export, so it must stay at root
export const publicHelper = () => console.log('public');

export const App = component$(() => {
	const result = helperFn('hello');
	return <div>{result} {SHARED_CONFIG.value}</div>;
});

export const Other = component$(() => {
	return <div>{SHARED_CONFIG.value}</div>;
});
"#
		.to_string(),
		snapshot: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_inline_component_with_event_handler() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

const Row = (props: { n: number }) => (
	<tr onClick$={() => console.log('row')}>
		<td>{props.n}</td>
	</tr>
);

export const Table = component$(() => (
	<table>
		<Row n={1} />
	</table>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_hook_with_task() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal, useTask$ } from '@qwik.dev/core';

const useLogger = () => {
	const count = useSignal(0);
	useTask$(() => console.log(count.value));
	return count;
};

export const Counter = component$(() => {
	const count = useLogger();
	return <p>{count.value}</p>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_inline_component_function_declaration() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

function Row(props: { n: number }) {
	return (
		<tr onClick$={() => console.log('row')}>
			<td>{props.n}</td>
		</tr>
	);
}

export const Table = component$(() => (
	<table>
		<Row n={1} />
	</table>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_hook_function_declaration() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal, useTask$ } from '@qwik.dev/core';

function useLogger() {
	const count = useSignal(0);
	useTask$(() => console.log(count.value));
	return count;
}

export const Counter = component$(() => {
	const count = useLogger();
	return <p>{count.value}</p>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_move_component_qrl_into_its_only_consumer() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

const Inner = component$(() => <p onClick$={() => console.log('inner')}>inner</p>);

export const Outer = component$(() => (
	<div>
		<Inner />
	</div>
));
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

/// Regression test: when a root variable is pulled in as a transitive dependency
/// for migration to segment A, but is also directly used by segment B, it must NOT
/// be migrated. Otherwise segment B loses access to it (the export is removed).
/// This reproduces the qwik-router bug where `currentScrollState` and `saveScrollHistory`
/// were migrated to the useTask segment but also needed by the goto segment.
#[test]
fn should_move_qrl_into_its_only_consumer() {
	test_input!(TestInput {
		code: r#"
import { $, component$ } from '@qwik.dev/core';

const greet = $(() => console.log('hi'));

export const Greeter = component$(() => {
	greet();
	return <p>hi</p>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn variable_migration_transitive_dep_used_by_other_segment() {
	let res = test_input!(TestInput {
		code: r#"
import { component$, $ } from '@qwik.dev/core';

// scrollState is used by both segments - must NOT be migrated
const scrollState = (el) => ({ x: el.scrollLeft, y: el.scrollTop });

// saveScroll is used by both segments - must NOT be migrated
const saveScroll = (s) => history.replaceState(s, '');

// bigHelper depends on scrollState and saveScroll, used only by App
const bigHelper = (el) => {
  const s = scrollState(el);
  saveScroll(s);
  return s;
};

export const App = component$(() => {
  // Uses bigHelper (which transitively uses scrollState and saveScroll)
  const s = bigHelper(document.body);
  return <div>{s.x}</div>;
});

export const Other = component$(() => {
  // Directly uses scrollState and saveScroll
  const s = scrollState(document.body);
  saveScroll(s);
  return <div>{s.y}</div>;
});
"#
		.to_string(),
		snapshot: true,
		..TestInput::default()
	});

	// Verify the fix: scrollState and saveScroll must be importable by both segments
	let output = res.unwrap();
	let other_segment = output
		.modules
		.iter()
		.find(|m| m.path.contains("Other_component"))
		.expect("Other_component segment should exist");

	// scrollState must be imported (not missing) in the Other segment
	assert!(
		other_segment.code.contains("scrollState")
			&& (other_segment.code.contains("import")
				|| other_segment.code.contains("const scrollState")),
		"scrollState must be available in Other segment (imported or inlined), got:\n{}",
		other_segment.code
	);
	assert!(
		other_segment.code.contains("saveScroll")
			&& (other_segment.code.contains("import")
				|| other_segment.code.contains("const saveScroll")),
		"saveScroll must be available in Other segment (imported or inlined), got:\n{}",
		other_segment.code
	);
}

#[test]
fn root_level_self_referential_qrl() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

// Root-level self-referential component
// The QRL should NOT be hoisted before the component function is defined
// or should use two-phase emission to avoid forward reference
export const Tree = component$((props) => {
	return (
		<div>
			{props.label}
			{props.children && props.children.map((child) => <Tree {...child} />)}
		</div>
	);
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn root_level_self_referential_qrl_inline() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

// Root-level self-referential component
// The QRL should NOT be hoisted before the component function is defined
// or should use two-phase emission to avoid forward reference
export const Tree = component$((props) => {
	return (
		<div>
			{props.label}
			{props.children && props.children.map((child) => <Tree {...child} />)}
		</div>
	);
});
"#
		.to_string(),
		filename: "./node_modules/qwik-tree/index.qwik.jsx".to_string(),
		transpile_jsx: true,
		is_server: Some(true),
		entry_strategy: EntryStrategy::Inline,
		mode: EmitMode::Dev,
		..TestInput::default()
	});
}

#[test]
fn component_level_self_referential_qrl() {
	test_input!(TestInput {
		code: r#"
import { component$, useComputed$ } from '@qwik.dev/core';
		
// Component-level self-referential component
export const Foo = component$((props) => {
	const sig = useComputed$(async ({cleanup}) => {
		const timer = setInterval(() => {
			sig.value++;
		}, 1000);
		cleanup(() => clearInterval(timer));
		return 0;
	});
	const other = useComputed$(async ({cleanup}) => {
		const timer = setInterval(() => {
			other.value++;
		}, 900);
		cleanup(() => clearInterval(timer));
		return 0;
	});
	return (
		<div>
			{other.value}
		</div>
	);
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn example_self_referential_component_migration() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

// Self-referential component: the Nested component references itself in its JSX
// This should be migrated to its segment using two-phase emission (let + assign)
// to avoid Temporal Dead Zone errors
export const Nested = component$(() => {
	return (
		<div>
			<Nested />
		</div>
	);
});

// Another self-referential component with conditional rendering
export const RecursiveList = component$((props) => {
	if (props.depth === 0) return <div>End</div>;
	return (
		<div>
			Level {props.depth}
			<RecursiveList depth={props.depth - 1} />
		</div>
	);
});

// Mutually recursive components: A references B, B references A
const ComponentA = component$(() => {
	return (
		<div>
			A
			<ComponentB />
		</div>
	);
});

const ComponentB = component$(() => {
	return (
		<div>
			B
			<ComponentA />
		</div>
	);
});

export const MutualExample = component$(() => {
	return <ComponentA />;
});
"#
		.to_string(),
		snapshot: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

// Non-snapshot tests for robust import resolution
#[test]
fn import_collision_with_renaming() {
	// Test that imports are correctly resolved from global context without fallback
	// This verifies the fix for SyntaxContext mismatch issues
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Test = component$(() => {
	return <div>Test</div>;
});
"#
		.to_string(),
		snapshot: false,
		..TestInput::default()
	});

	assert!(
		res.is_ok(),
		"Transform should succeed without fallback errors"
	);
	let output = res.unwrap();

	// Verify the entry module was created
	let entry = output.modules.iter().find(|m| m.is_entry);
	assert!(entry.is_some(), "Should have entry module");

	// Verify output modules contain generated code
	assert!(
		!output.modules.is_empty(),
		"Should generate at least one module"
	);
}

#[test]
fn explicit_imports_for_dev_qrls() {
	// Test that dev mode transform succeeds with explicit imports for hoisted items
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Test = component$(() => {
	const items = [1, 2, 3];
	return (
		<div>
			{items.map(item => <div>{item}</div>)}
		</div>
	);
});
"#
		.to_string(),
		mode: EmitMode::Dev,
		snapshot: false,
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed in dev mode");
	let output = res.unwrap();

	// Verify all modules have valid import structure
	for module in &output.modules {
		// Each module's code should be valid (contain component or segment code)
		assert!(
			!module.code.is_empty(),
			"Module {} should have code",
			module.path
		);
	}
}

#[test]
fn import_backed_qrl_hash_matches_across_relative_import_paths() {
	let code = r#"
import { $ } from '@qwik.dev/core';
import { name } from './utils/value';

export const value = $(name);
"#;

	let first = test_input!(TestInput {
		code: code.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let second = test_input!(TestInput {
		code: code.replace("./utils/value", "../shared/../utils/value"),
		filename: "src/routes/nested/b.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	assert_eq!(
		get_segment_hash_by_ctx_name(&first, "$"),
		get_segment_hash_by_ctx_name(&second, "$")
	);
}

#[test]
fn import_backed_qrl_hash_matches_namespace_member() {
	let named = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from './utils/value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	let namespace = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import * as ns from './utils/value';

export const value = $(ns.name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	assert_eq!(
		get_segment_hash_by_ctx_name(&named, "$"),
		get_segment_hash_by_ctx_name(&namespace, "$")
	);
}

#[test]
fn import_backed_qrl_hash_normalizes_backslashes_and_non_relative_paths() {
	let relative = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from '.\\utils\\value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let relative_normalized = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from './utils/value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let package_import = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from '@pkg/utils/value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	assert_eq!(
		get_segment_hash_by_ctx_name(&relative, "$"),
		get_segment_hash_by_ctx_name(&relative_normalized, "$")
	);
	assert_ne!(
		get_segment_hash_by_ctx_name(&relative_normalized, "$"),
		get_segment_hash_by_ctx_name(&package_import, "$")
	);
}

#[test]
fn import_backed_qrl_default_import_uses_import_based_prefix() {
	let output = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import css from './style.css';

export const value = $(css);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	let name = get_segment_name_by_ctx_name(&output, "$");
	assert!(
		name.starts_with("style_css_"),
		"Expected import-based prefix, got {}",
		name
	);
}

#[test]
fn import_backed_qrl_hash_falls_back_for_unsupported_paths() {
	let base = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import * as ns from './utils/value';

export const value = $(ns.name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let nested_member = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import * as ns from './utils/value';

export const value = $(ns.name.deep);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let computed_member = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import * as ns from './utils/value';

const key = 'name';
export const value = $(ns[key]);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let too_many_dotdots = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from '../../../value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/a.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();
	let too_many_dotdots_other_file = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { name } from '../../../value';

export const value = $(name);
"#
		.to_string(),
		filename: "src/routes/b.tsx".into(),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	assert_ne!(
		get_segment_hash_by_ctx_name(&base, "$"),
		get_segment_hash_by_ctx_name(&nested_member, "$")
	);
	assert_ne!(
		get_segment_hash_by_ctx_name(&base, "$"),
		get_segment_hash_by_ctx_name(&computed_member, "$")
	);
	assert_ne!(
		get_segment_hash_by_ctx_name(&too_many_dotdots, "$"),
		get_segment_hash_by_ctx_name(&too_many_dotdots_other_file, "$")
	);
}

#[test]
fn inlined_qrl_uses_identifier_reference_when_hoisted() {
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App = component$(() => {
	return <div>Hello</div>;
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		snapshot: false,
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed");
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");
	let compact_code: String = combined_code
		.chars()
		.filter(|c| !c.is_whitespace())
		.collect();

	assert!(
		compact_code.contains("_noopQrl(\"App_component_"),
		"Expected _noopQrl with symbol name.\nGenerated code:\n{}",
		combined_code
	);
	assert!(
		compact_code.contains(".s(App_component_")
			|| compact_code.contains(".s(TestComponent_component_"),
		"Expected s (setRef) call with hoisted identifier.\nGenerated code:\n{}",
		combined_code
	);
}

#[test]
fn inlined_qrl_uses_identifier_reference_when_hoisted_snapshot() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App = component$(() => {
	return <div>Hello</div>;
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		snapshot: true,
		..TestInput::default()
	});
}

#[test]
fn inlined_qrl_after_ref_identifiers_forward_ref() {
	// Test that inlinedQrl items are moved to come AFTER their referenced identifiers
	// even in cases where they might initially appear before them (e.g., third-party libs)
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
import { useComputedQrl } from '@qwik.dev/core';

export const TestComponent = component$(() => {
	// This should be hoisted with an identifier
	const asyncSig = useComputedQrl$(async () => {
		return 42;
	});
	return <div>{asyncSig}</div>;
});
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		snapshot: false,
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed");
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");

	// Verify that inlinedQrl uses an identifier reference
	let compact_code: String = combined_code
		.chars()
		.filter(|c| !c.is_whitespace())
		.collect();

	assert!(
		compact_code.contains("_noopQrl(\"TestComponent_component_"),
		"Expected _noopQrl with symbol name.\nGenerated code:\n{}",
		combined_code
	);
	assert!(
		compact_code.contains(".s(App_component_")
			|| compact_code.contains(".s(TestComponent_component_"),
		"Expected s (setRef) call with hoisted identifier.\nGenerated code:\n{}",
		combined_code
	);
}

// Non-snapshot tests for generalized q:p/q:ps
#[test]
fn loop_iteration_vars_with_params() {
	// Test that loop iteration variables with event handlers work correctly
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const Test = component$(() => {
	return (
		<div>
			{['a', 'b', 'c'].map((item, index) => (
				<button onClick$={() => console.log(item, index)}>
					{item}
				</button>
			))}
		</div>
	);
});
"#
		.to_string(),
		snapshot: false,
		..TestInput::default()
	});

	assert!(
		res.is_ok(),
		"Transform should succeed for loop with handlers"
	);
	let output = res.unwrap();

	// Verify modules were generated
	assert!(!output.modules.is_empty(), "Should have generated modules");

	// The transform should produce valid output without errors
	let entry_module = output.modules.iter().find(|m| m.is_entry);
	assert!(entry_module.is_some(), "Should have entry module");
}

#[test]
fn import_resolution_without_fallback() {
	// Test that imports are resolved correctly from explicit_imports without symbol-only fallbacks
	let res = test_input!(TestInput {
		code: r#"
import { signal, component$ } from '@qwik.dev/core';

export const Test = component$(() => {
	const sig = signal(0);
	return <div>{sig}</div>;
});
"#
		.to_string(),
		snapshot: false,
		..TestInput::default()
	});

	assert!(
		res.is_ok(),
		"Transform should succeed with proper import resolution"
	);
	let output = res.unwrap();

	// Verify all generated modules are valid
	for module in &output.modules {
		assert!(
			!module.code.is_empty(),
			"Module {} should have code",
			module.path
		);
		// Should not have symbol-only import mismatches that cause no-op fallbacks
	}
}

#[test]
fn should_work() {
	test_input!(TestInput {
		code: r#"
		import { component$ } from "@qwik.dev/core";
		import { globalAction$ } from "@qwik.dev/router";

		export const useSecretAction = globalAction$(
			async (payload) => console.log(payload) || 'hi'
		);

		export const SecretForm = component$(() => {
			const action = useSecretAction();
			return <div>{action.value}</div>
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn moves_captures_when_possible() {
	test_input!(TestInput {
		code: r#"
		import { component$, useSignal, $ } from "@qwik.dev/core";

		export const Test = component$(() => {
			const sig = useSignal(0);
			const foo = useSignal('foo');
			const bar = useSignal('bar');
			return <button onClick$={() => sig.value++} onDblClick$={() => foo.value+=sig.value} onHover$={() => sig.value+=bar.value}>{sig}</button>;
		});
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn fun_with_scopes() {
	let res = test_input!(TestInput {
		code: r#"
		import { inlinedQrl,$,component$,jsx,useStylesScoped$ } from '@qwik.dev/core';
			export default () => {
				const serverFnHash = globalThis.foo();
				const data = globalThis.bar();
				const qrl = inlinedQrl(null, serverFnHash, data.slice(1));
				console.log(qrl);
			}

			function Lifecycle(props, key, flags) {
				return component$(() => {
					return /* @__PURE__ */ jsx(Slot, {});
				})(props, key, flags);
			}
			export const rawFn = (event, element) => {
						handleFieldEvent(form, field, name, event, element, [
							"touched",
							"input"
						], getElementInput(element, field, type));
					}
			export function Field({ children, name, type, ...props }) {
				const { of: form } = props;
				const field = getFieldStore(form, name);
				return /* @__PURE__ */ jsx(Lifecycle, {
					store: field,
					...props,
					children: children(field, {
						name,
						autoFocus: isServer && !!field.error,
						ref: $((element) => {
							field.internal.elements.push(element);
						}),
						onInput$: $(rawFn),
					})
				}, name);
			}

			const STYLE_RED = `.container {background-color: red;}`;
			describe.each([])('$render.name: useStylesScoped', ({ render }) => {

				it('should render object style', async () => {
					const StyledComponent = component$(() => {
						const stylesScopedData = useStylesScoped$(STYLE_RED);
						const store = useStore({
							count: 10,
						});

						return (
							<button class={['container', `count-${store.count}`]} onClick$={() => store.count++}>
								Hello world
							</button>
						);
					});

					const { vNode, getStyles, document } = await render(<StyledComponent />, { debug });
				})
			})

			"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		is_server: Some(true),
		entry_strategy: EntryStrategy::Hoist,
		..TestInput::default()
	});
	// segments are drained and inlined for Hoist strategy
	assert!(res.is_ok());
}

#[test]
fn hmr() {
	test_input!(TestInput {
		code: r#"
		import { component$, component$, $ } from "@qwik.dev/core";

		export const TestGetsHmr = component$(() => {
			return <div>Test</div>;
		});
		export const TestNoHmr = componentQrl($(() => {
			return <div>Test</div>;
		}));
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		mode: EmitMode::Hmr,
		..TestInput::default()
	});
}

#[test]
fn example_lib_mode() {
	test_input!(TestInput {
		code: r#"
import { $, component$, server$, useStyle$, useTask$, useSignal } from '@qwik.dev/core';

export const Works = component$((props) => {
	useStyle$(STYLES);
	const text = 'hola';
	const sig = useSignal('hola');
	useTask$(() => {
		console.log(sig.value, text);
	});
	return (
		<div onClick$={server$(() => console.log('in server', sig.value, text))}></div>
	);
});

const STYLES = '.class {}';
"#
		.to_string(),
		mode: EmitMode::Lib,
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn lib_mode_inline_expressions() {
	let res = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const App = component$(() => {
	return <div>Hello</div>;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		entry_strategy: EntryStrategy::Hoist,
		transpile_ts: true,
		transpile_jsx: true,
		snapshot: false,
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed");
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");
	let compact_code: String = combined_code
		.chars()
		.filter(|c| !c.is_whitespace())
		.collect();

	// In lib mode, inlinedQrl should have inline expressions, not extracted identifiers
	assert!(
		compact_code.contains("inlinedQrl(("),
		"Expected inlinedQrl first arg to be an inline function expression in lib mode.\nGenerated code:\n{}",
		combined_code
	);
	// No _capturesObj(Obj) should be used
	assert!(
		!compact_code.contains("_capturesObj"),
		"Expected no _capturesObj.* in lib mode output.\nGenerated code:\n{}",
		combined_code
	);
}

#[test]
fn inlined_qrl_preserves_captures() {
	// Simulates lib-preprocessed code being processed by the app optimizer.
	// The inner inlinedQrl has 5 captures, including variables defined via
	// the outer function's _capturesObj reads.
	let res = test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useTaskQrl, useSignal, _capturesObj } from '@qwik.dev/core';

export function qwikifyQrl(reactCmp$, opts) {
	return componentQrl(inlinedQrl((props) => {
		const opts2 = _capturesObj._[0], reactCmp$2 = _capturesObj._[1];
		const hostRef = useSignal();
		const signal = useSignal();
		const text = 'hello';
		useTaskQrl(inlinedQrl(async ({ track }) => {
			const hostRef2 = _capturesObj._[0], reactCmp$3 = _capturesObj._[1], opts3 = _capturesObj._[2], signal2 = _capturesObj._[3], text2 = _capturesObj._[4];
			track(signal2);
			console.log(hostRef2, reactCmp$3, opts3, text2);
		}, "s_inner123", [hostRef, reactCmp$2, opts2, signal, text]));
	}, "s_outer456", [opts, reactCmp$]));
}
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		minify: MinifyMode::Simplify,
		transpile_ts: false,
		transpile_jsx: false,
		snapshot: false,
		mode: EmitMode::Prod,
		is_server: Some(true),
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed: {:?}", res.err());
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");

	// The inner inlinedQrl must preserve all 5 captures
	// Find the inner QRL call with captures (format: q_s_inner123.w([captures])
	// or inlinedQrl(ref, "s_inner123", [captures]))
	let search = combined_code
		.find("q_s_inner123.w(")
		.or_else(|| combined_code.find("\"s_inner123\""))
		.expect(&format!(
			"Should find s_inner123 call in output.\nGenerated code:\n{}",
			combined_code
		));

	// Find the captures array (the [...] argument)
	let after_hash = &combined_code[search..];
	let bracket_start = after_hash.find('[').expect(&format!(
		"Should find captures array for s_inner123.\nGenerated code:\n{}",
		combined_code
	));
	let bracket_end = after_hash[bracket_start..]
		.find(']')
		.expect("Should find end of captures array");
	let captures_str = &after_hash[bracket_start + 1..bracket_start + bracket_end];

	// Count commas to get number of captures (N commas = N+1 elements)
	let capture_count = if captures_str.trim().is_empty() {
		0
	} else {
		captures_str.split(',').count()
	};

	assert_eq!(
		capture_count, 5,
		"Inner inlinedQrl should have exactly 5 captures, but found {}.\nCaptures: '{}'\nFull code:\n{}",
		capture_count, captures_str, combined_code
	);

	// Verify specific capture names are present
	for name in &["hostRef", "reactCmp$2", "opts2", "signal", "text"] {
		assert!(
			captures_str.contains(name),
			"Capture '{}' should be present in inner captures array.\nCaptures: '{}'\nFull code:\n{}",
			name, captures_str, combined_code
		);
	}
}

#[test]
fn inlined_qrl_in_capture_is_extracted() {
	let output = test_input!(TestInput {
		code: r#"
import { inlinedQrl } from '@qwik.dev/core';

const context = {};
export const handler = inlinedQrl(() => {}, "outer_abc", [
	inlinedQrl(() => {}, "inner_def", [context]),
]);
"#
		.to_string(),
		entry_strategy: EntryStrategy::Segment,
		mode: EmitMode::Prod,
		is_server: Some(true),
		snapshot: false,
		..TestInput::default()
	})
	.unwrap();

	let segments: Vec<_> = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.map(|segment| segment.name.as_ref())
		.collect();
	assert!(
		segments.contains(&"s_def"),
		"nested QRL captured by another QRL must be emitted as a segment, got {segments:?}"
	);
}

#[test]
fn inlined_qrl_preserves_destructured_captures() {
	// Simulates a library .qwik.mjs file being processed by the app optimizer in SSR dev mode.
	// The library has destructured useCustomSignal() return value, and inner inlinedQrl captures
	// reference the destructured bindings. transform_props_destructuring must not collapse
	// the destructuring because it would break the explicit captures.
	let res = test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useComputedQrl, useSignal, useTaskQrl, _capturesObj, _jsxSorted } from '@qwik.dev/core';
import { useCustomSignal } from './use-custom-signal.qwik.mjs';

const MyComponent = componentQrl(inlinedQrl((props) => {
    const count = useSignal(0);
    const { openSig: isOpen } = useCustomSignal(props, { open: false });
    const label = useComputedQrl(inlinedQrl(() => {
        const count2 = _capturesObj._[0], isOpen2 = _capturesObj._[1];
        return count2.value + isOpen2.value;
    }, "MyComponent_component_label_useComputed_ABC123", [count, isOpen]));
    useTaskQrl(inlinedQrl(({ track }) => {
        const isOpen3 = _capturesObj._[0];
        track(() => isOpen3.value);
        console.log("isOpen changed:", isOpen3.value);
    }, "MyComponent_component_useTask_DEF456", [isOpen]));
    return _jsxSorted("div", null, {}, label.value, 0, null);
}, "MyComponent_component_MNO345"));

export { MyComponent };
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		minify: MinifyMode::None,
		transpile_ts: false,
		transpile_jsx: false,
		snapshot: false,
		mode: EmitMode::Dev,
		is_server: Some(true),
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed: {:?}", res.err());
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");

	// Verify isOpen survives transform_props_destructuring
	assert!(
		combined_code.contains("isOpen"),
		"isOpen should be present — transform_props_destructuring must not collapse destructured bindings in inlinedQrl function bodies.\nGenerated code:\n{}",
		combined_code
	);

	// Verify computed captures include both count and isOpen
	let computed_captures = combined_code
		.find("q_MyComponent_component_label_useComputed_ABC123.w(")
		.expect(&format!(
			"Should find computed QRL .w() call.\nGenerated code:\n{}",
			combined_code
		));
	let after = &combined_code[computed_captures..];
	let bracket_end = after.find("])").expect("Should find end of captures array");
	let captures_str = &after[..bracket_end + 1];
	assert!(
		captures_str.contains("count") && captures_str.contains("isOpen"),
		"Computed captures should include both count and isOpen.\nCaptures: '{}'\nFull code:\n{}",
		captures_str,
		combined_code
	);

	// Verify task captures include isOpen
	assert!(
		combined_code.contains("q_MyComponent_component_useTask_DEF456.w("),
		"Task QRL should have .w() captures with isOpen.\nGenerated code:\n{}",
		combined_code
	);
}

#[test]
fn inlined_qrl_preserves_legacy_destructured_captures() {
	// A library built before `_capturesObj` reads `_captures[N]`; the same guard must hold.
	// Simulates a library .qwik.mjs file being processed by the app optimizer in SSR dev mode.
	// The library has destructured useCustomSignal() return value, and inner inlinedQrl captures
	// reference the destructured bindings. transform_props_destructuring must not collapse
	// the destructuring because it would break the explicit captures.
	let res = test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useComputedQrl, useSignal, useTaskQrl, _captures, _jsxSorted } from '@qwik.dev/core';
import { useCustomSignal } from './use-custom-signal.qwik.mjs';

const MyComponent = componentQrl(inlinedQrl((props) => {
    const count = useSignal(0);
    const { openSig: isOpen } = useCustomSignal(props, { open: false });
    const label = useComputedQrl(inlinedQrl(() => {
        const count2 = _captures[0], isOpen2 = _captures[1];
        return count2.value + isOpen2.value;
    }, "MyComponent_component_label_useComputed_ABC123", [count, isOpen]));
    useTaskQrl(inlinedQrl(({ track }) => {
        const isOpen3 = _captures[0];
        track(() => isOpen3.value);
        console.log("isOpen changed:", isOpen3.value);
    }, "MyComponent_component_useTask_DEF456", [isOpen]));
    return _jsxSorted("div", null, {}, label.value, 0, null);
}, "MyComponent_component_MNO345"));

export { MyComponent };
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		minify: MinifyMode::None,
		transpile_ts: false,
		transpile_jsx: false,
		snapshot: false,
		mode: EmitMode::Dev,
		is_server: Some(true),
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed: {:?}", res.err());
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");

	// Verify isOpen survives transform_props_destructuring
	assert!(
		combined_code.contains("isOpen"),
		"isOpen should be present — transform_props_destructuring must not collapse destructured bindings in inlinedQrl function bodies.\nGenerated code:\n{}",
		combined_code
	);

	// Verify computed captures include both count and isOpen
	let computed_captures = combined_code
		.find("q_MyComponent_component_label_useComputed_ABC123.w(")
		.expect(&format!(
			"Should find computed QRL .w() call.\nGenerated code:\n{}",
			combined_code
		));
	let after = &combined_code[computed_captures..];
	let bracket_end = after.find("])").expect("Should find end of captures array");
	let captures_str = &after[..bracket_end + 1];
	assert!(
		captures_str.contains("count") && captures_str.contains("isOpen"),
		"Computed captures should include both count and isOpen.\nCaptures: '{}'\nFull code:\n{}",
		captures_str,
		combined_code
	);

	// Verify task captures include isOpen
	assert!(
		combined_code.contains("q_MyComponent_component_useTask_DEF456.w("),
		"Task QRL should have .w() captures with isOpen.\nGenerated code:\n{}",
		combined_code
	);
}

#[test]
fn lib_full_names_shortened_in_prod() {
	// Lib builds emit full symbol names (e.g. "Works_component_useTask_hash").
	// When a prod build consumes this lib, names should be shortened to "s_hash".
	let res = test_input!(TestInput {
		code: r#"
import { componentQrl, inlinedQrl, useTaskQrl, _capturesObj } from '@qwik.dev/core';

export const Works = componentQrl(inlinedQrl((props) => {
	const text = 'hola';
	useTaskQrl(inlinedQrl(() => {
		const text = _capturesObj._[0];
		console.log(text);
	}, "Works_component_useTask_pjo5U5Ikll0", [text]));
}, "Works_component_t45qL4vNGv0"));
"#
		.to_string(),
		entry_strategy: EntryStrategy::Hoist,
		minify: MinifyMode::Simplify,
		transpile_ts: false,
		transpile_jsx: false,
		snapshot: false,
		mode: EmitMode::Prod,
		..TestInput::default()
	});

	assert!(res.is_ok(), "Transform should succeed: {:?}", res.err());
	let output = res.unwrap();

	let combined_code = output
		.modules
		.iter()
		.map(|module| module.code.as_str())
		.collect::<Vec<_>>()
		.join("\n");

	// Prod should shorten to s_hash format
	assert!(
		combined_code.contains("s_pjo5U5Ikll0"),
		"Prod build should shorten inner QRL name to s_hash.\nGenerated code:\n{}",
		combined_code
	);
	assert!(
		combined_code.contains("s_t45qL4vNGv0"),
		"Prod build should shorten outer QRL name to s_hash.\nGenerated code:\n{}",
		combined_code
	);
	// Full names should NOT appear in prod output
	assert!(
		!combined_code.contains("Works_component"),
		"Prod build should not contain full symbol names.\nGenerated code:\n{}",
		combined_code
	);
}

#[test]
fn should_not_inline_exported_var_into_segment() {
	test_input!(TestInput {
		code: r#"
		import { wrapperFn, getEnv } from 'utils';
		import { formAction$, valiForm$ } from 'forms';

		const flagEnabled = getEnv().PUBLIC_FEATURE;
		export const FeatureSchema = wrapperFn(flagEnabled);

		export const featureAction = formAction$(async (requestEvent) => {
			return {
				status: 'success',
			};
		}, valiForm$(FeatureSchema));
		"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_auto_export_var_shadowed_in_catch() {
	test_input!(TestInput {
		code: r#"
import { formAction$ } from 'forms';
import { translate } from 'i18n';

const t = translate();
export const action = formAction$((data) => {
  try {
    return { status: 'success' };
  } catch (err) {
    const t = translate();
    return { status: 'error', message: t('error-key') };
  }
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_auto_export_var_shadowed_in_do_while() {
	test_input!(TestInput {
		code: r#"
import { formAction$ } from 'forms';
const x = 'module-level';
export const action = formAction$((data) => {
  let i = 0;
  do {
    const x = 'shadowed';
    i++;
  } while (i < 3);
  return {};
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_auto_export_var_shadowed_in_switch() {
	test_input!(TestInput {
		code: r#"
import { formAction$ } from 'forms';
const x = 'module-level';
export const action = formAction$((data) => {
  switch (data.kind) {
    case 'a': {
      const x = 'shadowed-in-block';
      return x;
    }
    case 'b': {
      const x = 'shadowed-in-case';
      return x;
    }
  }
  return x;
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_not_auto_export_var_shadowed_in_labeled_block() {
	test_input!(TestInput {
		code: r#"
import { formAction$ } from 'forms';
const x = 'module-level';
export const action = formAction$((data) => {
  label: {
    const x = 'shadowed';
    break label;
  }
  return {};
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_module_level_var_used_in_both_main_and_qrl() {
	// Minimal repro: module-level variable used both in main module scope
	// AND inside a $() closure. The optimizer must keep (or re-export) the
	// variable in the main module — moving it only to the chunk is a bug.
	test_input!(TestInput {
		code: r#"
import { $, isServer } from '@qwik.dev/core';

const state = {
  counter: 0,
  id: Math.random().toString(36).slice(2, 8),
};

console.log('Module init, id:', state.id);

export function doSomething() {
  if (!isServer) {
    state.counter++;
  }
}

export function useHook() {
  const fn = $(() => {
    state.counter++;
    console.log(state.id);
  });
  return fn;
}

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_auto_export_shared_let_kept_in_parent() {
	// A module-scope `let` that is referenced by a segment AND still needed in the
	// main module stays in the parent and is auto-exported as a normal binding.
	// Segments become separate ES modules, so mutations from a segment won't be
	// visible in the parent — that's the developer's responsibility.
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

let counter = 0;

export function bumpFromRoot() {
  counter++;
}

export const readFromSegment = $(() => {
  console.log(counter);
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_preserve_let_when_migrated_into_segment() {
	// A module-scope `let` that is exclusive to a single segment is moved into that
	// segment; its declaration kind must be preserved so mutation inside the
	// segment still works.
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

let counter = 0;

export const bump = $(() => {
  counter++;
  return counter;
});
		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_non_migrated_binding_from_shared_destructuring_declarator() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const { a, b } = {
  a: 1,
  b: 2,
};

console.log('root', b);

export const handler = $(() => {
  console.log('qrl', a);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_root_var_used_by_export_decl_and_qrl() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const shared = {
  id: 'abc',
};

export const exportedValue = shared.id;

export const handler = $(() => {
  console.log(shared.id);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_migrate_destructured_binding_with_imported_dependency() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { source } from 'lib';

const { a } = source;

export const handler = $(() => {
  console.log(a);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_non_migrated_binding_from_shared_array_destructuring_declarator() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const [a, b] = [1, 2];

console.log('root', b);

export const handler = $(() => {
  console.log('qrl', a);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_non_migrated_binding_from_shared_destructuring_with_default() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const { a = 1, b } = { b: 2 };

console.log('root', b);

export const handler = $(() => {
  console.log('qrl', a);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_non_migrated_binding_from_shared_destructuring_with_rest() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const { a, ...rest } = { a: 1, b: 2, c: 3 };

console.log('root', rest.b, rest.c);

export const handler = $(() => {
  console.log('qrl', a);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn should_keep_root_var_used_by_exported_function_and_qrl() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

const shared = {
  id: 'abc',
};

export function readShared() {
  return shared.id;
}

export const handler = $(() => {
  console.log(shared.id);
});

		"#
		.to_string(),
		transpile_jsx: true,
		transpile_ts: true,
		..TestInput::default()
	});
}

#[test]
fn worker_qrl_segment_dev_snapshot() {
	test_input!(TestInput {
		code: r#"
import { worker$ } from '@qwik.dev/core';

export const runInWorker = worker$(() => 'hello');
"#
		.to_string(),
		filename: "src/routes/index.tsx".into(),
		mode: EmitMode::Dev,
		snapshot: true,
		..TestInput::default()
	});
}

#[test]
fn worker_qrl_segment_prod_snapshot() {
	test_input!(TestInput {
		code: r#"
import { worker$ } from '@qwik.dev/core';

export const runInWorker = worker$(() => 'hello');
"#
		.to_string(),
		filename: "src/routes/index.tsx".into(),
		mode: EmitMode::Prod,
		snapshot: true,
		..TestInput::default()
	});
}

#[test]
fn worker_qrl_direct_event_dev_snapshot() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';
import { worker$ } from '@qwik.dev/core/worker';

export default component$(() => {
  const count = useSignal(0);
  return <button onClick$={worker$(() => count.value++)}>Move work to worker</button>;
});
"#
		.to_string(),
		filename: "src/routes/index.tsx".into(),
		mode: EmitMode::Dev,
		transpile_jsx: true,
		transpile_ts: true,
		snapshot: true,
		..TestInput::default()
	});
}

#[test]
fn direct_qrl_marker_in_qrl_wrapper_uses_dollar_context() {
	let output = test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';
import { routeLoaderQrl } from '@qwik.dev/router';

export const useSession = routeLoaderQrl($(() => 'session'));
export const standalone = $(() => 'standalone');
"#
		.to_string(),
		snapshot: true,
		..TestInput::default()
	})
	.unwrap();

	let session_segment = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.find(|segment| segment.name.starts_with("useSession_routeLoaderQrl_"))
		.expect("routeLoaderQrl segment should exist");
	assert_eq!(session_segment.ctx_name.as_ref(), "routeLoader$");

	let standalone_segment = output
		.modules
		.iter()
		.filter_map(|module| module.segment.as_ref())
		.find(|segment| segment.name.starts_with("standalone_"))
		.expect("standalone segment should exist");
	assert_eq!(standalone_segment.ctx_name.as_ref(), "$");
}

impl TestInput {
	pub fn default() -> Self {
		Self {
			filename: "test.tsx".to_string(),
			dev_path: None,
			src_dir: "/user/qwik/src/".to_string(),
			root_dir: None,
			code: "/user/qwik/src/".to_string(),
			entry_strategy: EntryStrategy::Segment,
			minify: MinifyMode::Simplify,
			transpile_ts: false,
			transpile_jsx: false,
			preserve_filenames: false,
			explicit_extensions: false,
			snapshot: true,
			mode: EmitMode::Test,
			scope: None,
			core_module: None,
			reg_ctx_name: None,
			strip_exports: None,
			strip_ctx_name: None,
			strip_event_handlers: false,
			is_server: None,
		}
	}
}

#[test]
fn should_preserve_non_ident_explicit_captures() {
	let res = test_input!(TestInput {
		code: r#"
import { _capturesObj, inlinedQrl } from '@qwik.dev/core';

const left = 1;
const right = 2;

export const task = inlinedQrl(() => {
	const left = _capturesObj._[0];
	const middle = _capturesObj._[1];
	const right = _capturesObj._[2];
	return middle ? left : right;
}, 'task', [left, true, right]);
"#
		.to_string(),
		mode: EmitMode::Dev,
		..TestInput::default()
	});

	// check to make sure no snapshot regression in captures
	let output = res.unwrap();
	let entry_module = output
		.modules
		.iter()
		.find(|m| m.segment.is_none())
		.expect("entry module not found");
	let compact_code: String = entry_module
		.code
		.chars()
		.filter(|c| !c.is_whitespace())
		.collect();

	assert!(
		compact_code.contains(".w([left,true,right])"),
		"expected transformed capture array [left, true, right] to be preserved, got:\n{}",
		entry_module.code
	);
}

#[test]
fn should_transform_loop_handler_between_declarators() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const prefix = props.prefix, rows = props.items.map((item) => (
    <button onClick$={() => props.select$(prefix, item)} />
  ));
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_in_destructuring_default() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const { prefix, rows = props.items.map((item) => (
    <button onClick$={() => props.select$(prefix, item)} />
  )) } = props;
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_in_awaited_destructuring_default() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$(async (props) => {
  const { prefix, rows = await Promise.resolve(props.items.map((item) => (
    <button onClick$={() => props.select$(prefix, item)} />
  ))) } = props;
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_handler_with_awaited_default_receiver() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$(async (props) => {
  const { prefix, rows = (await props.loadItems()).map((item) => (
    <button onClick$={() => props.select$(prefix, item)} />
  )) } = props;
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_nested_loop_handler_in_destructuring_default() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const Facets = component$((props) => {
  const { rows = props.facets.map((facet) => facet.items.map((item) => (
    <input onChange$={() => props.toggle$(facet.slug, item.slug)} />
  ))) } = props;
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_helper_repeated_calls() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = props.prefix; function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item)} />); } const first = renderRows(); prefix = 'updated'; return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_alias() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = props.prefix; const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item)} />); const alias = renderRows; prefix = 'updated'; return <div>{alias()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_branches() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = props.prefix; const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item)} />); if (props.updated) { prefix = 'updated'; return <div>{renderRows()}</div>; } return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_forward_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item)} />); let prefix = props.prefix; prefix = 'updated'; return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_forward_const_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
 const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item)} />);
 const prefix = props.prefix;
 return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true,  ..TestInput::default() });
}

#[test]
fn should_transform_loop_assigned_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = 'initial';
return <div>{props.items.map(item => {
  prefix = item.name;
  return <button onClick$={() => props.select$(prefix, item.name)} />;
})}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_for_of_assigned_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = 'initial';
const rows = [];
for (const item of props.items) {
  prefix = item.name;
  rows.push(<button onClick$={() => props.select$(prefix, item.name)} />);
}
return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_helper_assigned_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = 'initial';
const setPrefix = value => { prefix = value; };
return <div>{props.items.map(item => { setPrefix(item.name); return <button onClick$={() => props.select$(prefix, item.name)} />; })}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_alias_assigned_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
let prefix = 'initial';
const setPrefix = value => { prefix = value; }; const alias = setPrefix;
return <div>{props.items.map(item => { alias(item.name); return <button onClick$={() => props.select$(prefix, item.name)} />; })}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_callback_assigned_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
 let prefix = 'initial';
 const run = action => action();
 return <div>{props.items.map(item => {
   run(() => { prefix = item.name; });
   return <button onClick$={() => props.select$(prefix, item.name)} />;
 })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_stable_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
const prefix = props.prefix;

return <div>{props.items.map(item => {  return <button onClick$={() => props.select$(prefix, item.name)} />; })}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_shadowed_write() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
const prefix = props.prefix;
const setPrefix = prefix => { prefix = props.change$(prefix); props.log$(prefix, prefix); };
return <div>{props.items.map(item => { setPrefix(item.name); return <button onClick$={() => props.select$(prefix, item.name)} />; })}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_array_assigned_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
 let prefix = 'initial';
 return <div>{props.items.map(item => {
 [prefix] = [item.name];
 return <button onClick$={() => props.select$(prefix, item.name)} />;
 })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_object_assigned_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
 let prefix = 'initial';
 return <div>{props.items.map(item => {
 ({ name: prefix } = item);
 return <button onClick$={() => props.select$(prefix, item.name)} />;
 })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_destructuring_key_read() {
	let output = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const key = props.key;
  let prefix = 'initial';
  return <div>{props.items.map(item => {
    ({ [key]: prefix } = item);
    props.log$(prefix);
    return <button onClick$={() => props.select$(key, item.name)} />;
  })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	})
	.unwrap();
	let component = output
		.modules
		.iter()
		.find(|module| module.code.contains("props.items.map"))
		.unwrap();
	assert!(!component.code.contains("\"q:ps\""));
}

#[test]
fn should_transform_loop_destructuring_default_read() {
	let output = test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const fallback = props.fallback;
  let prefix = 'initial';
  return <div>{props.items.map(item => {
    ({ prefix = fallback } = item);
    props.log$(prefix);
    return <button onClick$={() => props.select$(fallback, item.name)} />;
  })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	})
	.unwrap();
	let component = output
		.modules
		.iter()
		.find(|module| module.code.contains("props.items.map"))
		.unwrap();
	assert!(!component.code.contains("\"q:ps\""));
}

#[test]
fn should_transform_loop_helper_multiple_declarators() {
	test_input!(TestInput {
 code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />), prefix = props.prefix;
  return <div>{renderRows()}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_call_in_declaration() {
	test_input!(TestInput {
 code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />), prefix = props.prefix, rows = renderRows();
  return <div>{rows}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_parenthesized_update_capture() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let prefix = 0;
  return <div>{props.items.map(item => {
    (prefix)++;
    return <button onClick$={() => props.select$(prefix, item.name)} />;
  })}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_for_of_head_capture() {
	test_input!(TestInput {
 code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let prefix = props.prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const rows = [];
  for (prefix of ['first', 'second']) { rows.push(...renderRows()); }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_for_in_head_capture() {
	test_input!(TestInput {
 code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let prefix = props.prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const rows = [];
  for (prefix in { first: 0, second: 0 }) { rows.push(...renderRows()); }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_handler_in_parameter_default() {
	test_input!(TestInput {
 code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  function renderRows({ prefix, rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />) } = props) { return rows; }
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_handler_in_arrow_parameter_default() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = ({ prefix, rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />) } = props) => rows;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_in_array() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const callbacks = [renderRows];
  const prefix = props.prefix;
  return <div>{callbacks[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_in_array_declaration() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />), callbacks = [renderRows], prefix = props.prefix;
  return <div>{callbacks[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_handler_before_var_initializer() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix, rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />), prefix = 'later';
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_reinitialized_before_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = 'first';
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const callbacks = [renderRows];
  var prefix = 'second';
  return <div>{callbacks[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_reinitialized_between_helper_calls() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = 'first';
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const first = renderRows();
  var prefix = 'second';
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_call_after_capture_declarator() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const callbacks = [renderRows];
  const prefix = props.prefix, rows = callbacks[0]();
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_var_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  return <div>{renderRows()}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_capture_after_helper_storage() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const callbacks = [renderRows];
  var prefix = props.prefix;
  return <div>{callbacks[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_handler_before_single_var_initializer() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  var prefix = props.prefix;
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_between_helper_calls() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_between_declarators() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  var first = renderRows(), prefix = props.prefix, second = renderRows();
  return <div>{first}{second}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_between_alias_calls() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let alias = renderRows;
  const first = alias();
  var prefix = props.prefix;
  alias = renderRows;
  return <div>{first}{alias()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_between_branch_calls() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let first;
  if (props.items.length) {
    first = renderRows();
  }
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_array_pattern() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const first = renderRows();
  var [prefix] = [props.prefix];
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_first_var_initialization_object_pattern() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const first = renderRows();
  var { prefix } = props;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_inline_component_var_props_destructure() {
	test_input!(TestInput {
		code: r#"
export const List = (props) => {
  var { prefix } = props;
  prefix = 'updated';
  return <div>{prefix}</div>;
};
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_inline_component_let_props_destructure() {
	test_input!(TestInput {
		code: r#"
export const List = (props) => {
  let { prefix } = props;
  prefix = 'updated';
  return <div>{prefix}</div>;
};
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_destructured_array_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const [render] = [renderRows];
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_destructured_object_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const { render } = { render: renderRows };
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_conditional_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const render = props.items.length ? renderRows : renderRows;
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_destructured_helper_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const [render] = [renderRows];
  const first = render();
  var prefix = props.prefix;
  return <div>{first}{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_capture_named_padding() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let _2 = props.prefix;
  const change = () => { _2 = 'changed'; };
  return <div>{props.items.map(item => <button onClick$={() => props.select$(_2, item.name)} />)}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_for_of_var_head() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const rows = [];
  for (var prefix of ['first', 'second']) { rows.push(...renderRows()); }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_for_in_var_head() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const rows = [];
  for (var prefix in { first: 1, second: 2 }) { rows.push(...renderRows()); }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_function_scoped_var_in_block() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  if (props.items.length) {
    var prefix = props.prefix;
    props.select$('setup', 'ready');
  }
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_function_scoped_var_in_for() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const rows = [];
  for (var prefix = props.prefix; rows.length < 1;) { rows.push(...renderRows()); }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_uncaptured_var_initializers() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var first = props.first, second = props.second;
  return <div title={[first, second]}>{props.items.map(item => <button onClick$={() => props.select$(props.prefix, item.name)} />)}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_promoted_capture_consolidated_props() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const Panel = component$(({ showAll }) => {
  return <button onClick$={() => { showAll.value = true; }}>Show all</button>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_shared_padding_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let first = props.prefix + ':first';
  let _2 = props.prefix + ':second';
  const change = () => { first = 'x'; _2 = 'y'; };
  return <div>{props.items.map(item => <button onClick$={() => props.select$(first, item.name)} onMouseDown$={() => props.select$(_2, item.name)} />)}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_shadowed_helper_name() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  function independent() { const renderRows = () => []; return renderRows(); }
  independent();
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_assigned_helper_alias() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let render;
  render = renderRows;
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_assigned_alias_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let render;
  render = renderRows;
  const first = render();
  var prefix = props.prefix;
  return <div>{first}{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_branch_assigned_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let render;
  if (props.items.length) { render = renderRows; }
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_factory_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = (() => () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />))();
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_factory_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = (() => () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />))();
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_helper_in_call_result() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const renders = [renderRows].map(fn => fn);
  var prefix = props.prefix;
  return <div>{renders[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_handler_with_awaited_map_argument() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$(async (props) => {
  const { rows = props.items.map(item => <button onClick$={() => props.select$(props.prefix, item.name)} />, await props.context) } = props;
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_var_in_block() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  {
    var prefix = props.prefix;
    return <div>{props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />)}</div>;
  }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_var_in_branch() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let rows = [];
  if (props.items.length) {
    var prefix = props.prefix;
    rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  }
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_named_factory() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const makeRender = () => () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const renderRows = makeRender();
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_function_argument() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const identity = fn => fn;
  const renderRows = identity(() => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />));
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_conditional_factory() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = (() => props.items.length ? () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />) : () => [])();
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_factory_returning_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const makeRender = () => renderRows;
  const render = makeRender();
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_named_factory_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const makeRender = () => () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const renderRows = makeRender();
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_argument_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const identity = fn => fn;
  const renderRows = identity(() => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />));
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_in_nested_blocks() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  {
    const marker = props.prefix;
    props.select$('setup', marker);
    {
      var prefix = marker;
      return <div>{props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />)}</div>;
    }
  }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_in_try() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  try {
    var prefix = props.prefix;
    return <div>{props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />)}</div>;
  } finally { props.select$('setup', 'ready'); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_in_label() {
	test_input!(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let rows = [];
  render: {
    var prefix = props.prefix;
    if (!props.items.length) break render;
    rows = props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  }
  return <div>{rows}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn should_transform_loop_var_in_nested_branch() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  if (props.items.length) {
    const marker = props.prefix;
    props.select$('setup', marker);
    {
      var prefix = marker;
      return <div>{props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />)}</div>;
    }
  }
  return <div />;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_var_in_while() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const rows = [];
  let index = 0;
  while (index < 2) {
    var prefix = String(index++);
    rows.push(...props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />));
  }
  return <div>{rows}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_property_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const holder = {};
  holder.render = renderRows;
  var prefix = props.prefix;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_pushed_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const callbacks = [];
  callbacks.push(renderRows);
  var prefix = props.prefix;
  return <div>{callbacks[0]()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_setter_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  let render;
  const holder = { set callback(value) { render = value; } };
  holder.callback = renderRows;
  var prefix = props.prefix;
  return <div>{render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_property_helper_across_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const holder = {};
  holder.render = renderRows;
  const first = holder.render();
  var prefix = props.prefix;
  return <div>{first}{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_property_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix;
  const renderRows = () => props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />);
  const holder = {};
  holder.render = renderRows;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_nullable_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  let prefix = props.prefix;
  if (props.change) prefix = 'changed';
  return <div>{props.items.map(item => <button onClick$={() => props.select$(prefix, 'fixed')} />)}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_track_signal_read_through_non_null_assertion() {
	test_input!(TestInput { code: r#"
import { component$, type Signal } from '@qwik.dev/core';
export const List = component$((props: { rows: { open?: Signal<boolean>; error: unknown }[] }) => {
  return <div>{props.rows.map((row) => <p aria-expanded={!row.open!.value}>{row.open!.value ? 'open' : 'closed'}{(row.error as Error).message}</p>)}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_logical_property_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => { for (const item of props.items) { return <button onClick$={() => prefix === 'stable' ? props.select$('stable', item.name) : props.select$('wrong', item.name)} />; } };
  const holder = {};
  holder.render ||= renderRows;
  var prefix = props.prefix;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_array_property_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => { for (const item of props.items) { return <button onClick$={() => prefix === 'stable' ? props.select$('stable', item.name) : props.select$('wrong', item.name)} />; } };
  const holder = {};
  [holder.render] = [renderRows];
  var prefix = props.prefix;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_object_property_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const renderRows = () => { for (const item of props.items) { return <button onClick$={() => prefix === 'stable' ? props.select$('stable', item.name) : props.select$('wrong', item.name)} />; } };
  const holder = {};
  ({ render: holder.render } = { render: renderRows });
  var prefix = props.prefix;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_logical_property_capture() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix;
  const renderRows = () => { for (const item of props.items) { return <button onClick$={() => prefix === 'stable' ? props.select$('stable', item.name) : props.select$('wrong', item.name)} />; } };
  const holder = {};
  holder.render ||= renderRows;
  return <div>{holder.render()}</div>;
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_hoisted_helper_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
  function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_hoisted_helper() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const prefix = props.prefix;
  return <div>{renderRows()}</div>;
  function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_hoisted_var() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
  function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_stable_hoisted_var_declarators() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix, rows = renderRows();
  return <div>{rows}</div>;
  function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_hoisted_function_reference() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const callbacks = [renderRows];
  var prefix = props.prefix;
  return <div>{callbacks[0]()}</div>;
  function renderRows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_hoisted_function_chain() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  var prefix = props.prefix;
  return <div>{renderRows()}</div>;
  function renderRows() { return rows(); }
  function rows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn should_transform_loop_hoisted_function_chain_initialization() {
	test_input!(TestInput { code: r#"
import { component$ } from '@qwik.dev/core';
export const List = component$((props) => {
  const first = renderRows();
  var prefix = props.prefix;
  return <div>{first}{renderRows()}</div>;
  function renderRows() { return rows(); }
  function rows() { return props.items.map(item => <button onClick$={() => props.select$(prefix, item.name)} />); }
});
"#.to_string(), transpile_ts: true, transpile_jsx: true, ..TestInput::default() });
}

#[test]
fn fn_signal_deps_hold_only_variables() {
	test_input!(TestInput {
		code: r#"
import { component$, type Signal } from '@qwik.dev/core';

type Flag = Signal<boolean>;
type Output = { shorten?: Flag; a?: any; b?: any };

export const List = component$((props: { outputs: Output[] }) => {
  return (
    <div>
      {props.outputs.map((o) => (
        <button
          aria-expanded={!o.shorten!.value}
          aria-pressed={(o.shorten as Flag).value}
          aria-busy={(o.a || o.b).shorten.value}
          aria-hidden={(o.a as Flag) ? o.b.value : false}
        />
      ))}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn fn_signal_deps_carry_computed_keys() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';

export const List = component$((props: { outputs: any[] }) => {
  const sig = useSignal(false);
  return (
    <div>
      {props.outputs.map((o) => (
        <button
          class={{ [o.name]: sig.value }}
          data-flags={{ [o]: sig.value }}
          aria-busy={(o.a || { [o.name]: sig }).shorten.value}
        />
      ))}
    </div>
  );
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn member_read_keeps_value_across_write() {
	test_input!(TestInput {
		code: r#"
export const make = (data, allocate, needsInflation, pending) => {
  const restoreRoot = (id) => {
    const typeIndex = id * 2;
    const typeId = data[typeIndex];
    const value = data[typeIndex + 1];
    if (typeId === 0) {
      return value;
    }
    const target = allocate(typeId, value);
    data[typeIndex] = 0;
    data[typeIndex + 1] = target;
    if (needsInflation(typeId)) {
      pending.push([target, typeId, value]);
    }
    return target;
  };
  return restoreRoot;
};
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn member_read_through_alias_keeps_value_across_write() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const readThroughAlias = (data) => {
	const alias = data;
	const value = alias[0];
	data[0] = 1;
	return value;
};

export const readThroughDestructuredAlias = (data) => {
	const { items } = data;
	const value = items[0];
	data.items[0] = 1;
	return value;
};

export const readProp = component$((props) => {
	const alias = props;
	const value = alias.title;
	return value;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	for read in ["data[0]", "data.items[0]"] {
		assert!(
			code.contains(&format!(
				"const value = {read};\n    {read} = 1;\n    return value;"
			)),
			"{code}"
		);
	}
	assert!(code.contains("return props.title;"), "{code}");
}

#[test]
fn member_read_in_mixed_const_keeps_value_across_write() {
	let output = test_input_fn(TestInput {
		code: r#"
export const read = (data) => {
	const first = data[0], zero = 0, second = data[1];
	data[0] = 1;
	return [first, zero, second];
};
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	assert!(
		code.contains("const first = data[0], second = data[1];\n    data[0] = 1;"),
		"{code}"
	);
}

#[test]
fn member_read_keeps_value_from_mutable_prop() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const readDestructuredProp = component$(({ data }) => {
	const value = data[0];
	data[0] = 1;
	return value;
});

export const readThroughPropField = component$((props) => {
	const alias = props;
	const data = alias.data;
	const value = data[0];
	data[0] = 1;
	return value;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	for read in ["_rawProps.data[0]", "props.data[0]"] {
		assert!(
			code.contains(&format!(
				"const value = {read};\n    {read} = 1;\n    return value;"
			)),
			"{code}"
		);
	}
}

#[test]
fn member_read_evaluates_dynamic_prop_key_before_next_statement() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const readProp = component$((props) => {
	const alias = props;
	const value = alias[props.getKey()];
	props.mark();
	return value;
});

export const readStaticKey = component$((props) => {
	const alias = props;
	const key = 'title';
	const value = alias[key];
	return value;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	assert!(
		code.contains("const value = props[props.getKey()];\n    props.mark();\n    return value;"),
		"{code}"
	);
	assert!(code.contains("return props['title'];"), "{code}");
}

#[test]
fn mixed_const_keeps_rest_binding_before_its_use() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const readRest = component$((props) => {
	const { a, ...rest } = props, value = Object.keys(rest);
	return value;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	assert!(
		code.contains("...rest } = props, value = Object.keys(rest);"),
		"{code}"
	);
}

#[test]
fn alias_keeps_original_value_when_parameter_is_reassigned() {
	for write in [
		"data = [1];",
		"(data) = [1];",
		"([data] = [[1]]);",
		"([(data)] = [[1]]);",
		"for (data of [[1]]) {}",
		"for (var data of [[1]]) {}",
		"var data = [1];",
		"(() => { data = [1]; })();",
	] {
		let output = test_input_fn(TestInput {
			code: format!(
				r#"
export const read = (data) => {{
	const alias = data;
	{write}
	return alias[0];
}};
"#
			),
			mode: EmitMode::Lib,
			minify: MinifyMode::None,
			..TestInput::default()
		})
		.unwrap();
		let code = &output.modules[0].code;
		assert!(code.contains("const alias = data;"), "{write}:\n{code}");
		assert!(code.contains("return alias[0];"), "{write}:\n{code}");
	}
}

#[test]
fn props_alias_keeps_original_value_when_parameter_is_reassigned() {
	let output = test_input_fn(TestInput {
		code: r#"
import { component$ } from '@qwik.dev/core';

export const read = component$((props) => {
	const alias = props;
	props = { title: 'new' };
	const title = alias.title;
	return title;
});
"#
		.to_string(),
		mode: EmitMode::Lib,
		minify: MinifyMode::None,
		..TestInput::default()
	})
	.unwrap();
	let code = &output.modules[0].code;
	assert!(code.contains("const alias = props;"), "{code}");
	assert!(code.contains("const title = alias.title;"), "{code}");
}

#[test]
fn keeps_return_apart_from_a_folded_constant() {
	test_input!(TestInput {
		code: r#"
import { $ } from '@qwik.dev/core';

export const isReady = $((value) => {
  if (value === null) return!0;
  if (value === 0) return-1+2;
  return!1;
});
"#
		.to_string(),
		..TestInput::default()
	});
}

#[test]
fn event_handler_rest_param_keeps_captures() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  return <button onClick$={(...args) => { last.value = args[0].type; }}>{last.value}</button>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}

#[test]
fn event_handler_rest_param_in_loop_keeps_captures() {
	test_input!(TestInput {
		code: r#"
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  const items = ['a'];
  return <div>{items.map((item) => <button onClick$={(...args) => { last.value = item + args[0].type; }}>{last.value}</button>)}</div>;
});
"#
		.to_string(),
		transpile_ts: true,
		transpile_jsx: true,
		..TestInput::default()
	});
}
