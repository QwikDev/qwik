import type { TransformModulesOptions } from '../../src/optimizer/types/types.js';
import { mkFilePath, mkSourceText } from '../../src/optimizer/types/brands.js';

export type SnapshotOptions = Partial<
  Pick<
    TransformModulesOptions,
    | 'transpileTs'
    | 'transpileJsx'
    | 'mode'
    | 'entryStrategy'
    | 'minify'
    | 'explicitExtensions'
    | 'preserveFilenames'
    | 'isServer'
    | 'stripExports'
    | 'stripCtxName'
    | 'regCtxName'
    | 'stripEventHandlers'
    | 'scope'
  >
> & {
  filename?: string;
  srcDir?: string;
  devPath?: string;
};

export const DEFAULT_OPTIONS: Required<
  Pick<SnapshotOptions, 'transpileTs' | 'transpileJsx' | 'mode' | 'minify' | 'filename' | 'srcDir'>
> & { entryStrategy: { type: 'segment' } } = {
  transpileTs: false,
  transpileJsx: false,
  mode: 'test',
  entryStrategy: { type: 'segment' },
  minify: 'simplify',
  filename: 'test.tsx',
  srcDir: '/user/qwik/src/',
};

export const SNAPSHOT_OPTIONS: Record<string, SnapshotOptions> = {
  migrated_qrl_pure: {
    filename: 'node_modules/library/index.qwik.mjs',
    entryStrategy: { type: 'smart' },
    mode: 'prod',
    isServer: false,
  },
  should_transform_loop_stable_hoisted_var: { transpileTs: true, transpileJsx: true },
  should_transform_loop_stable_hoisted_var_declarators: { transpileTs: true, transpileJsx: true },
  should_transform_loop_hoisted_function_reference: { transpileTs: true, transpileJsx: true },
  should_transform_loop_hoisted_function_chain: { transpileTs: true, transpileJsx: true },
  should_transform_loop_hoisted_function_chain_initialization: {
    transpileTs: true,
    transpileJsx: true,
  },

  should_transform_loop_logical_property_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_array_property_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_object_property_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_stable_logical_property_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_hoisted_helper_initialization: { transpileTs: true, transpileJsx: true },
  should_transform_loop_stable_hoisted_helper: { transpileTs: true, transpileJsx: true },

  should_transform_loop_property_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_pushed_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_setter_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_property_helper_across_initialization: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_stable_property_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_nullable_capture: { transpileTs: true, transpileJsx: true },
  should_track_signal_read_through_non_null_assertion: { transpileTs: true, transpileJsx: true },

  should_transform_loop_named_factory: { transpileTs: true, transpileJsx: true },
  should_transform_loop_function_argument: { transpileTs: true, transpileJsx: true },
  should_transform_loop_conditional_factory: { transpileTs: true, transpileJsx: true },
  should_transform_loop_factory_returning_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_named_factory_across_initialization: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_argument_across_initialization: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_in_nested_blocks: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_in_try: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_in_label: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_in_nested_branch: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_in_while: { transpileTs: true, transpileJsx: true },
  should_transform_loop_shared_padding_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_shadowed_helper_name: { transpileTs: true, transpileJsx: true },
  should_transform_loop_assigned_helper_alias: { transpileTs: true, transpileJsx: true },
  should_transform_loop_assigned_alias_across_initialization: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_branch_assigned_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_factory_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_factory_across_initialization: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_in_call_result: { transpileTs: true, transpileJsx: true },
  should_transform_loop_handler_with_awaited_map_argument: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_stable_var_in_block: { transpileTs: true, transpileJsx: true },
  should_transform_loop_stable_var_in_branch: { transpileTs: true, transpileJsx: true },
  should_transform_promoted_capture_consolidated_props: { transpileTs: true, transpileJsx: true },
  should_transform_loop_destructured_array_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_destructured_object_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_conditional_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_destructured_helper_across_initialization: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_capture_named_padding: { transpileTs: true, transpileJsx: true },
  should_transform_loop_for_of_var_head: { transpileTs: true, transpileJsx: true },
  should_transform_loop_for_in_var_head: { transpileTs: true, transpileJsx: true },
  should_transform_loop_function_scoped_var_in_block: { transpileTs: true, transpileJsx: true },
  should_transform_loop_function_scoped_var_in_for: { transpileTs: true, transpileJsx: true },
  should_transform_loop_uncaptured_var_initializers: { transpileTs: true, transpileJsx: true },
  should_transform_inline_component_var_props_destructure: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_inline_component_let_props_destructure: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_array_pattern: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_object_pattern: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_between_declarators: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_between_alias_calls: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_between_branch_calls: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_first_var_initialization_between_helper_calls: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_var_capture_after_helper_storage: { transpileTs: true, transpileJsx: true },
  should_transform_loop_handler_before_single_var_initializer: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_var_reinitialized_before_helper: { transpileTs: true, transpileJsx: true },
  should_transform_loop_var_reinitialized_between_helper_calls: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_helper_call_after_capture_declarator: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_stable_var_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_in_array: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_in_array_declaration: { transpileTs: true, transpileJsx: true },
  should_transform_loop_handler_before_var_initializer: { transpileTs: true, transpileJsx: true },

  should_transform_loop_handler_in_arrow_parameter_default: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_helper_multiple_declarators: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_call_in_declaration: { transpileTs: true, transpileJsx: true },
  should_transform_loop_parenthesized_update_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_for_of_head_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_for_in_head_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_handler_in_parameter_default: { transpileTs: true, transpileJsx: true },

  should_transform_loop_destructuring_default_read: { transpileTs: true, transpileJsx: true },
  should_transform_loop_destructuring_key_read: { transpileTs: true, transpileJsx: true },
  should_transform_loop_object_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_array_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_shadowed_write: { transpileTs: true, transpileJsx: true },
  should_transform_loop_stable_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_callback_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_alias_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_for_of_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_assigned_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_forward_const_capture: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_helper_forward_capture: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_branches: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_alias: { transpileTs: true, transpileJsx: true },
  should_transform_loop_helper_repeated_calls: { transpileTs: true, transpileJsx: true },
  should_transform_nested_loop_handler_in_destructuring_default: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_with_awaited_default_receiver: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_in_awaited_destructuring_default: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_in_destructuring_default: { transpileTs: true, transpileJsx: true },
  should_transform_loop_handler_between_declarators: { transpileTs: true, transpileJsx: true },
  smart_visible_task_heavy_library: {
    entryStrategy: { type: 'smart' },
    transpileTs: true,
    transpileJsx: true,
    mode: 'prod',
  },
  smart_lifted_event_captures: {
    entryStrategy: { type: 'smart' },
    transpileTs: true,
    transpileJsx: true,
    mode: 'prod',
  },
  example_1: {},
  example_2: {},
  example_3: {},
  example_4: {},
  example_5: {},
  example_6: {},
  example_7: {},
  example_8: {},
  example_9: {},
  example_with_tagname: {},
  example_with_style: {},
  example_dead_code: {},
  example_lightweight_functional: {},
  example_strip_exports_unused: { stripExports: ['onGet'] },
  example_strip_exports_used: { stripExports: ['onGet'] },
  issue_476: {},
  example_ts_enums_no_transpile: {},
  special_jsx: {},

  example_10: { filename: 'project/test.tsx' },
  example_11: { filename: 'project/test.tsx', entryStrategy: { type: 'single' } },
  example_exports: { filename: 'project/test.tsx', transpileTs: true },
  issue_117: { filename: 'project/test.tsx', entryStrategy: { type: 'single' } },
  example_fix_dynamic_import: {
    filename: 'project/folder/test.tsx',
    entryStrategy: { type: 'single' },
  },
  example_default_export: {
    filename: 'src/routes/_repl/[id]/[[...slug]].tsx',
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'smart' },
    explicitExtensions: true,
  },
  example_default_export_index: {
    filename: 'src/components/mongo/index.tsx',
    entryStrategy: { type: 'inline' },
  },
  example_default_export_invalid_ident: { filename: 'src/components/mongo/404.tsx' },
  example_jsx_keyed_dev: {
    filename: 'project/index.tsx',
    srcDir: '/src/project',
    transpileTs: true,
    transpileJsx: true,
    mode: 'dev',
    explicitExtensions: true,
  },
  example_strip_client_code: {
    filename: 'components/component.tsx',
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
    stripCtxName: ['useClientMount$'],
    stripEventHandlers: true,
  },
  support_windows_paths: {
    filename: 'components\\apps\\apps.tsx',
    srcDir: 'C:\\users\\apps',
    transpileJsx: true,
    isServer: false,
    entryStrategy: { type: 'segment' },
  },
  example_qwik_react: {
    filename: '../node_modules/@qwik.dev/react/index.qwik.mjs',
    entryStrategy: { type: 'segment' },
    explicitExtensions: true,
  },
  example_qwik_react_inline: {
    filename: '../node_modules/@qwik.dev/react/index.qwik.mjs',
    entryStrategy: { type: 'inline' },
    explicitExtensions: true,
  },

  example_functional_component_2: { transpileTs: true, transpileJsx: true },
  example_functional_component_capture_props: { transpileTs: true, transpileJsx: true },
  example_invalid_references: { transpileTs: true, transpileJsx: true },
  example_invalid_segment_expr1: { transpileTs: true, transpileJsx: true },
  example_capture_imports: { transpileTs: true, transpileJsx: true },
  example_capturing_fn_class: { transpileTs: true, transpileJsx: true },
  example_reexport_imported_styles: { transpileTs: true, transpileJsx: true },
  example_renamed_exports: { transpileTs: true, transpileJsx: true },
  example_jsx: { transpileTs: true, transpileJsx: true },
  example_jsx_listeners: { transpileTs: true, transpileJsx: true },
  example_qwik_conflict: { transpileTs: true, transpileJsx: true },
  example_custom_inlined_functions: { transpileTs: true, transpileJsx: true },
  example_missing_custom_inlined_functions: { transpileTs: true, transpileJsx: true },
  example_skip_transform: { transpileTs: true, transpileJsx: true },
  example_use_client_effect: { transpileTs: true, transpileJsx: true },
  example_import_assertion: { transpileTs: true, transpileJsx: true },
  issue_150: { transpileTs: true, transpileJsx: true },
  event_handler_rest_param_keeps_captures: { transpileTs: true, transpileJsx: true },
  event_handler_rest_param_in_loop_keeps_captures: { transpileTs: true, transpileJsx: true },
  issue_964: { transpileTs: true, transpileJsx: true },
  example_immutable_analysis: { transpileTs: true, transpileJsx: true },
  example_ts_enums_issue_1341: { transpileTs: true, transpileJsx: true },
  example_ts_enums: { transpileTs: true, transpileJsx: true },
  example_spread_jsx: { transpileTs: true, transpileJsx: true },
  example_moved_helper_spread_with_key: { transpileTs: true, transpileJsx: true },
  example_export_issue: { transpileTs: true, transpileJsx: true },
  example_getter_generation: { transpileTs: true, transpileJsx: true },
  issue_5008: { transpileTs: true, transpileJsx: true },
  example_of_synchronous_qrl: { transpileTs: true, transpileJsx: true },
  example_strip_server_code: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'segment' },
    stripCtxName: ['server'],
    mode: 'prod',
    isServer: true,
  },
  example_server_auth: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'segment' },
  },

  example_multi_capture: { transpileTs: true },

  lib_mode_fn_signal: { transpileJsx: true },
  impure_template_fns: { transpileJsx: true },

  example_functional_component: { minify: 'none' },

  example_inlined_entry_strategy: { entryStrategy: { type: 'inline' } },
  example_parsed_inlined_qrls: {
    entryStrategy: { type: 'inline' },
    mode: 'prod',
  },

  example_explicit_ext_transpile: {
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_explicit_ext_no_transpile: {
    explicitExtensions: true,
    entryStrategy: { type: 'single' },
  },
  example_jsx_import_source: {
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_jsx_keyed: {
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_transpile_jsx_only: {
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_class_name: {
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_mutable_children: {
    entryStrategy: { type: 'hoist' },
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_immutable_function_components: {
    entryStrategy: { type: 'hoist' },
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
  },
  example_transpile_ts_only: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    explicitExtensions: true,
  },
  example_preserve_filenames: {
    entryStrategy: { type: 'inline' },
    transpileJsx: true,
    preserveFilenames: true,
    explicitExtensions: true,
  },
  example_preserve_filenames_segments: {
    entryStrategy: { type: 'segment' },
    transpileTs: true,
    transpileJsx: true,
    preserveFilenames: true,
    explicitExtensions: true,
  },

  example_prod_node: { mode: 'prod' },
  example_build_server: { isServer: true, mode: 'prod' },
  example_dev_mode: {
    mode: 'dev',
    transpileTs: true,
    transpileJsx: true,
  },
  example_dev_mode_inlined: {
    mode: 'dev',
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    transpileJsx: true,
  },
  example_noop_dev_mode: {
    mode: 'dev',
    devPath: '/hello/from/dev/test.tsx',
    transpileTs: true,
    transpileJsx: true,
    stripEventHandlers: true,
    stripCtxName: ['server'],
  },

  example_use_optimization: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    isServer: false,
  },
  example_optimization_issue_3561: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    isServer: false,
  },
  example_optimization_issue_4386: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    isServer: false,
  },
  example_optimization_issue_3542: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    isServer: false,
  },
  example_optimization_issue_3795: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    transpileJsx: true,
    isServer: false,
  },

  example_use_server_mount: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'smart' },
  },
  example_manual_chunks: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'smart' },
  },

  example_derived_signals_div: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_issue_4438: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_derived_signals_children: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_derived_signals_multiple_children: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_derived_signals_complext_children: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_derived_signals_cmp: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_issue_33443: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },
  example_issue_6920_hoisted_alias_capture: {
    transpileJsx: true,
    transpileTs: true,
    entryStrategy: { type: 'hoist' },
  },

  example_drop_side_effects: {
    transpileTs: true,
    transpileJsx: true,
    isServer: false,
    mode: 'dev',
    entryStrategy: { type: 'segment' },
    stripCtxName: ['server'],
  },
  example_reg_ctx_name_segments: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    transpileJsx: true,
    regCtxName: ['server'],
    stripEventHandlers: true,
  },
  example_reg_ctx_name_segments_inlined: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    transpileJsx: true,
    regCtxName: ['server'],
  },
  example_reg_ctx_name_segments_hoisted: {
    entryStrategy: { type: 'hoist' },
    transpileTs: true,
    transpileJsx: true,
    regCtxName: ['server'],
  },
  only_server_dollar_registers_rpc_symbols: {
    entryStrategy: { type: 'hoist' },
    transpileTs: true,
    regCtxName: ['server'],
  },

  example_props_optimization: {
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
    transpileTs: true,
  },
  dynamic_props_defaults_do_not_subscribe_component: {
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
    transpileTs: true,
  },
  dynamic_props_defaults_in_separate_segments: {
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
    transpileTs: true,
  },
  local_shadowing_destructured_prop: {
    transpileTs: true,
    transpileJsx: true,
  },
  destructured_prop_as_computed_key_in_nested_closure: {
    transpileTs: true,
    transpileJsx: true,
  },
  destructured_prop_named_like_jsx_tag: {
    transpileTs: true,
    transpileJsx: true,
  },
  jsx_tag_names_are_not_segment_uses: {
    transpileTs: true,
    transpileJsx: true,
  },
  jsx_lowercase_tag_outside_segments: {
    transpileTs: true,
    transpileJsx: true,
  },
  jsx_member_tag_object_is_captured: {
    transpileTs: true,
    transpileJsx: true,
  },
  destructured_prop_used_as_member_tag: {
    transpileTs: true,
    transpileJsx: true,
  },
  jsx_tag_named_like_inlined_const: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  jsx_tag_names_without_jsx_transpile: {},
  jsx_underscore_component_tag: {
    transpileTs: true,
    transpileJsx: true,
  },
  nested_destructure_rebinding_prop_name: {
    transpileTs: true,
    transpileJsx: true,
  },
  destructured_props_as_jsx_tags: {
    transpileTs: true,
    transpileJsx: true,
  },
  destructured_props_as_jsx_tags_inline: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  captured_props_as_jsx_tags: {
    transpileTs: true,
    transpileJsx: true,
  },
  captured_props_as_jsx_tags_inline: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  captured_props_shadowed_in_segment: {
    transpileTs: true,
    transpileJsx: true,
  },
  captured_props_shadowed_in_segment_inline: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  should_not_consolidate_loop_params_named_like_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_not_consolidate_locals_named_like_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_keep_loop_params_named_like_imports: {
    transpileTs: true,
    transpileJsx: true,
  },
  nested_segments_number_captured_raw_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  nested_segments_number_captured_raw_props_inline: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  nested_segment_param_does_not_collide_with_captured_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  repeated_use_context_destructures_get_distinct_bindings: {
    transpileTs: true,
    transpileJsx: true,
  },
  example_input_bind: {
    entryStrategy: { type: 'inline' },
    transpileTs: true,
    transpileJsx: true,
    mode: 'prod',
  },

  destructure_args_colon_props: { transpileTs: true, transpileJsx: true },
  destructure_args_colon_props2: { transpileTs: true, transpileJsx: true },
  destructure_args_colon_props3: { transpileTs: true, transpileJsx: true },
  destructure_args_inline_cmp_block_stmt: { transpileTs: true, transpileJsx: true },
  destructure_args_inline_cmp_block_stmt2: { transpileTs: true, transpileJsx: true },
  destructure_args_inline_cmp_expr_stmt: { transpileTs: true, transpileJsx: true },
  example_component_with_event_listeners_inside_loop: { transpileTs: true, transpileJsx: true },
  fn_signal_deps_carry_computed_keys: { transpileTs: true, transpileJsx: true },
  fn_signal_deps_hold_only_variables: { transpileTs: true, transpileJsx: true },
  hmr: { transpileTs: true, transpileJsx: true, mode: 'hmr' },
  hoisted_fn_signal_in_loop: { transpileTs: true, transpileJsx: true },
  issue_7216_add_test: { transpileTs: true, transpileJsx: true },
  moves_captures_when_possible: { transpileTs: true, transpileJsx: true },
  should_convert_jsx_events: { transpileTs: true, transpileJsx: true },
  should_convert_passive_jsx_events: { transpileTs: true, transpileJsx: true },
  should_convert_rest_props: { transpileTs: true, transpileJsx: true },
  should_destructure_args: { transpileTs: true, transpileJsx: true },
  should_disable_multiple_rules_from_single_directive: { transpileTs: true, transpileJsx: true },
  should_disable_passive_warning_with_qwik_disable_next_line: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_disable_qwik_transform_error_by_code: { transpileTs: true, transpileJsx: true },
  should_extract_multiple_qrls_with_item_and_index: { transpileTs: true, transpileJsx: true },
  should_extract_multiple_qrls_with_item_and_index_and_capture_ref: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_extract_single_qrl: { transpileTs: true, transpileJsx: true },
  should_extract_single_qrl_2: { transpileTs: true, transpileJsx: true },
  should_extract_single_qrl_with_index: { transpileTs: true, transpileJsx: true },
  should_extract_single_qrl_with_nested_components: { transpileTs: true, transpileJsx: true },
  should_handle_dangerously_set_inner_html: { transpileTs: true, transpileJsx: true },
  should_ignore_passive_jsx_events_without_handlers: { transpileTs: true, transpileJsx: true },
  should_ignore_preventdefault_with_passive: { transpileTs: true, transpileJsx: true },
  should_keep_module_level_var_used_in_both_main_and_qrl: { transpileTs: true, transpileJsx: true },
  should_auto_export_shared_let_kept_in_parent: { transpileTs: true, transpileJsx: true },
  should_preserve_let_when_migrated_into_segment: { transpileTs: true, transpileJsx: true },
  should_keep_non_migrated_binding_from_shared_array_destructuring_declarator: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_keep_non_migrated_binding_from_shared_destructuring_declarator: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_keep_non_migrated_binding_from_shared_destructuring_with_default: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_keep_non_migrated_binding_from_shared_destructuring_with_rest: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_keep_root_var_used_by_export_decl_and_qrl: { transpileTs: true, transpileJsx: true },
  should_keep_root_var_used_by_exported_function_and_qrl: { transpileTs: true, transpileJsx: true },
  should_keep_passive_directive_on_dynamic_tag_jsx_split: { transpileTs: true, transpileJsx: true },
  should_make_dynamic_tag_jsx_split_with_strip_event_handlers: {
    transpileTs: true,
    transpileJsx: true,
    stripEventHandlers: true,
  },
  should_make_component_jsx_split_with_bind: { transpileTs: true, transpileJsx: true },
  should_make_dynamic_tag_jsx_split_with_event_handlers: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_make_dynamic_tag_jsx_split_with_computed_event_prop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_treat_computed_string_event_key_like_plain_key_on_dynamic_tag: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_treat_computed_string_event_key_with_comment_like_plain_key: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_make_dynamic_tag_jsx_split_with_lowercase_event_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_make_dynamic_tag_jsx_split_with_shorthand_event_prop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_mark_props_as_var_props_for_inner_cmp: { transpileTs: true, transpileJsx: true },
  should_merge_attributes_with_spread_props: { transpileTs: true, transpileJsx: true },
  should_merge_attributes_with_spread_props_before_and_after: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_merge_bind_checked_and_on_input: { transpileTs: true, transpileJsx: true },
  should_merge_bind_value_and_on_input: { transpileTs: true, transpileJsx: true },
  should_merge_on_input_and_bind_checked: { transpileTs: true, transpileJsx: true },
  should_merge_on_input_and_bind_value: { transpileTs: true, transpileJsx: true },
  should_migrate_destructured_binding_with_imported_dependency: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_move_bind_value_to_var_props: { transpileTs: true, transpileJsx: true },
  should_move_props_related_to_iteration_variables_to_var_props: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_not_auto_export_var_shadowed_in_catch: { transpileTs: true, transpileJsx: true },
  should_not_auto_export_var_shadowed_in_do_while: { transpileTs: true, transpileJsx: true },
  should_not_auto_export_var_shadowed_in_labeled_block: { transpileTs: true, transpileJsx: true },
  should_not_auto_export_var_shadowed_in_switch: { transpileTs: true, transpileJsx: true },
  should_not_inline_exported_var_into_segment: { transpileTs: true, transpileJsx: true },
  should_not_split_member_expression_spreads: { transpileTs: true, transpileJsx: true },
  should_not_transform_bind_checked_in_var_props_for_jsx_split: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_not_transform_bind_value_in_var_props_for_jsx_split: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_not_wrap_fn: { transpileTs: true, transpileJsx: true },
  should_not_wrap_ternary_function_operator_with_fn: { transpileTs: true, transpileJsx: true },
  should_not_wrap_var_template_string: { transpileTs: true, transpileJsx: true },
  should_only_disable_the_next_line: { transpileTs: true, transpileJsx: true },
  should_split_props_with_key_after_spread: { transpileTs: true, transpileJsx: true },
  should_split_spread_props: { transpileTs: true, transpileJsx: true },
  should_split_spread_props_with_additional_prop: { transpileTs: true, transpileJsx: true },
  should_split_spread_props_with_additional_prop2: { transpileTs: true, transpileJsx: true },
  should_split_spread_props_with_additional_prop3: { transpileTs: true, transpileJsx: true },
  should_split_spread_props_with_additional_prop4: { transpileTs: true, transpileJsx: true },
  should_split_spread_props_with_additional_prop5: { transpileTs: true, transpileJsx: true },
  should_transform_block_scoped_variables_and_item_index_in_loop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_block_scoped_variables_in_loop: { transpileTs: true, transpileJsx: true },
  should_transform_component_with_normal_function: { transpileTs: true, transpileJsx: true },
  should_transform_handler_in_for_of_loop: { transpileTs: true, transpileJsx: true },
  should_transform_handlers_capturing_cross_scope_in_nested_loops: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_after_capture_reassignment: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_assigned_to_const_before_use: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_handler_in_function_declared_after_return: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_loop_multiple_handler_with_different_captures: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_multiple_block_scoped_variables_and_item_index_in_loop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_multiple_block_scoped_variables_in_loop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_multiple_event_handlers: { transpileTs: true, transpileJsx: true },
  should_transform_multiple_event_handlers_case2: { transpileTs: true, transpileJsx: true },
  should_transform_nested_loop_handlers_in_expression_bodied_component: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_nested_loop_handlers_in_paren_less_callbacks: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_nested_loops: { transpileTs: true, transpileJsx: true },
  should_transform_nested_loops_handler_captures_only_inner_scope: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_qrls_in_ternary_expression: { transpileTs: true, transpileJsx: true },
  should_transform_same_element_one_handler_with_captures_one_without: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_single_loop_handler_in_expression_bodied_component: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_three_nested_loops_handler_captures_outer_only: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_transform_two_handlers_capturing_different_block_scope_in_loop: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_work: { transpileTs: true, transpileJsx: true },
  should_keep_render_local_component_props_var: { transpileTs: true, transpileJsx: true },
  should_wrap_inner_inline_component_prop: { transpileTs: true, transpileJsx: true },
  should_wrap_logical_expression_in_template: { transpileTs: true, transpileJsx: true },
  should_wrap_object_with_fn_signal: { transpileTs: true, transpileJsx: true },
  should_wrap_prop_from_destructured_array: { transpileTs: true, transpileJsx: true },
  should_wrap_store_expression: { transpileTs: true, transpileJsx: true },
  should_wrap_type_asserted_variables_in_template: { transpileTs: true, transpileJsx: true },

  component_level_self_referential_qrl: {},
  example_segment_variable_migration: {},
  should_move_inline_component_with_event_handler: { transpileTs: true, transpileJsx: true },
  should_move_hook_with_task: { transpileTs: true, transpileJsx: true },
  should_move_inline_component_function_declaration: { transpileTs: true, transpileJsx: true },
  should_move_hook_function_declaration: { transpileTs: true, transpileJsx: true },
  should_move_component_qrl_into_its_only_consumer: { transpileTs: true, transpileJsx: true },
  should_move_qrl_into_its_only_consumer: { transpileTs: true, transpileJsx: true },
  rename_builder_io: { transpileJsx: true },
  root_level_self_referential_qrl: {},
  should_not_transform_events_on_non_elements: {},
  should_transform_event_names_without_jsx_transpile: {},
  should_transform_passive_event_names_without_jsx_transpile: {},
  should_preserve_non_ident_explicit_captures: {},
  ternary_prop: { transpileJsx: true },
  transform_qrl_in_regular_prop: { transpileJsx: true },

  fun_with_scopes: {
    transpileTs: true,
    transpileJsx: true,
    isServer: true,
    entryStrategy: { type: 'hoist' },
  },
  example_lib_mode: { transpileTs: true, transpileJsx: true, mode: 'lib' },
  should_ignore_null_inlined_qrl: {
    transpileTs: true,
    transpileJsx: true,
  },
  should_not_generate_conflicting_props_identifiers: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'hoist' },
  },
  should_not_move_over_side_effects: {
    transpileTs: true,
    transpileJsx: true,
  },

  root_level_self_referential_qrl_inline: {
    filename: './node_modules/qwik-tree/index.qwik.jsx',
    transpileJsx: true,
    isServer: true,
    entryStrategy: { type: 'inline' },
    mode: 'dev',
  },

  example_props_wrapping: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  example_props_wrapping2: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  example_props_wrapping_children: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },
  example_props_wrapping_children2: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'inline' },
  },

  example_qwik_router_client: {
    filename: '../node_modules/@qwik.dev/router/index.qwik.mjs',
    explicitExtensions: true,
  },

  example_self_referential_component_migration: { transpileJsx: true },

  inlined_qrl_uses_identifier_reference_when_hoisted_snapshot: {
    transpileTs: true,
    transpileJsx: true,
    entryStrategy: { type: 'hoist' },
  },

  should_keep_capture_free_sync_handler_direct_when_sibling_moves_captures: {
    transpileTs: true,
    transpileJsx: true,
  },

  worker_qrl_segment_dev_snapshot: {
    filename: 'src/routes/index.tsx',
    mode: 'dev',
  },
  worker_qrl_segment_prod_snapshot: {
    filename: 'src/routes/index.tsx',
    mode: 'prod',
  },
  worker_qrl_direct_event_dev_snapshot: {
    filename: 'src/routes/index.tsx',
    mode: 'dev',
    transpileTs: true,
    transpileJsx: true,
  },

  preserves_captured_reads_before_mutating_the_binding: {
    entryStrategy: { type: 'inline' },
  },
  removes_inlined_declarators_from_mixed_const_statements: { minify: 'none' },

  relative_paths: {
    srcDir: '/path/to/app/src/thing',
    transpileTs: true,
    transpileJsx: true,
    explicitExtensions: true,
    entryStrategy: { type: 'segment' },
  },
};

export function getSnapshotTransformOptions(
  snapshotName: string,
  inputCode: string,
  inputs?: ReadonlyArray<{ path: string; code: string }>
): TransformModulesOptions {
  const overrides = SNAPSHOT_OPTIONS[snapshotName] ?? {};
  const filename = overrides.filename ?? DEFAULT_OPTIONS.filename;
  const srcDir = overrides.srcDir ?? DEFAULT_OPTIONS.srcDir;

  return {
    input: inputs?.map((input) => ({
      path: mkFilePath(input.path),
      code: mkSourceText(input.code),
      devPath: overrides.devPath,
    })) ?? [
      { path: mkFilePath(filename), code: mkSourceText(inputCode), devPath: overrides.devPath },
    ],
    srcDir: mkFilePath(srcDir),
    transpileTs: overrides.transpileTs ?? DEFAULT_OPTIONS.transpileTs,
    transpileJsx: overrides.transpileJsx ?? DEFAULT_OPTIONS.transpileJsx,
    mode: overrides.mode ?? DEFAULT_OPTIONS.mode,
    entryStrategy: overrides.entryStrategy ?? DEFAULT_OPTIONS.entryStrategy,
    minify: overrides.minify ?? DEFAULT_OPTIONS.minify,
    explicitExtensions: overrides.explicitExtensions,
    preserveFilenames: overrides.preserveFilenames,
    isServer: overrides.isServer,
    stripExports: overrides.stripExports,
    stripCtxName: overrides.stripCtxName,
    regCtxName: overrides.regCtxName,
    stripEventHandlers: overrides.stripEventHandlers,
    scope: overrides.scope,
  };
}
