import * as v from 'valibot';
import { DEVTOOLS_MESSAGES } from './messages';
import type { DevtoolsVNodeTreeNode } from './vnode';
import type { DevtoolsRenderEvent } from './perf';

const MAX_TREE_DEPTH = 500;
const MAX_TREE_NODES = 50_000;
const MAX_STRING_LENGTH = 10_000;

const boundedString = v.pipe(v.string(), v.maxLength(MAX_STRING_LENGTH));

// All-optional object schemas otherwise accept arrays as empty objects.
const plainObject = v.custom<Record<string, unknown>>(
  (value) => Object.prototype.toString.call(value) === '[object Object]'
);

const TreeNodeSchema: v.GenericSchema<DevtoolsVNodeTreeNode> = v.object({
  name: v.optional(boundedString),
  id: boundedString,
  source: v.optional(v.object({ file: boundedString })),
  label: v.optional(boundedString),
  props: v.optional(
    v.pipe(
      plainObject,
      v.object({
        'q:id': v.optional(boundedString),
        __colonId: v.optional(boundedString),
        __qrlPath: v.optional(boundedString),
        __qrlChunk: v.optional(boundedString),
      })
    )
  ),
  children: v.optional(v.array(v.lazy(() => TreeNodeSchema))),
});

const RenderEventSchema: v.GenericSchema<DevtoolsRenderEvent> = v.object({
  component: boundedString,
  phase: boundedString,
  duration: v.pipe(v.number(), v.finite()),
  timestamp: v.pipe(v.number(), v.finite()),
});

const ContainerInfoSchema = v.object({
  detected: v.boolean(),
  version: v.nullable(boundedString),
  renderMode: v.nullable(boundedString),
  containerState: v.nullable(boundedString),
  base: v.nullable(boundedString),
  manifestHash: v.nullable(boundedString),
  containerCount: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  runtime: v.nullable(boundedString),
});

const pageSource = v.literal(DEVTOOLS_MESSAGES.pageSource);

/** What the inspected page posts on `window`: untrusted, so every field is checked. */
const PageWindowMessageSchema = v.variant('type', [
  v.object({
    source: pageSource,
    type: v.literal(DEVTOOLS_MESSAGES.types.componentTreeUpdate),
    tree: v.array(TreeNodeSchema),
  }),
  v.object({
    source: pageSource,
    type: v.literal(DEVTOOLS_MESSAGES.types.render),
    event: RenderEventSchema,
  }),
  v.object({
    type: v.literal('__QWIK_DT_ELEMENT_PICKED'),
    treeNodeId: v.nullish(boundedString),
  }),
]);

const ErrorTypeSchema = v.custom<`${string}_ERROR`>(
  (input) =>
    typeof input === 'string' && input.length <= MAX_STRING_LENGTH && input.endsWith('_ERROR')
);

/** What the content script, background and panel exchange over the extension channel. */
const ExtensionMessageSchema = v.union([
  v.object({
    type: v.picklist(['DETECT_QWIK', 'START_INSPECT', 'STOP_INSPECT', 'PAGE_CHANGED', 'OK']),
  }),
  v.object({ type: v.literal('QWIK_DETECTION_RESULT'), payload: ContainerInfoSchema }),
  v.object({
    type: v.literal('ELEMENT_PICKED'),
    payload: v.pipe(
      plainObject,
      v.object({
        qId: v.optional(boundedString),
        colonId: v.optional(boundedString),
        treeNodeId: v.optional(boundedString),
      })
    ),
  }),
  v.object({
    type: v.literal(DEVTOOLS_MESSAGES.types.componentTreeUpdate),
    payload: v.array(TreeNodeSchema),
  }),
  v.object({ type: v.literal(DEVTOOLS_MESSAGES.types.render), payload: RenderEventSchema }),
  v.object({ type: ErrorTypeSchema, payload: v.object({ error: boundedString }) }),
]);

export type PageWindowMessage = v.InferOutput<typeof PageWindowMessageSchema>;
export type ExtensionMessage = v.InferOutput<typeof ExtensionMessageSchema>;
export type QwikContainerInfo = v.InferOutput<typeof ContainerInfoSchema>;

/** Walks `children` iteratively so a deep or cyclic tree is rejected before schema recursion. */
function exceedsTreeLimits(value: unknown, field: 'tree' | 'payload'): boolean {
  const root = (value as Record<string, unknown> | null)?.[field];
  if (!Array.isArray(root)) {
    return false;
  }

  const stack: Array<[unknown[], number]> = [[root, 1]];
  let nodes = 0;
  while (stack.length > 0) {
    const [list, depth] = stack.pop()!;
    if (depth > MAX_TREE_DEPTH) {
      return true;
    }
    for (const node of list) {
      if (++nodes > MAX_TREE_NODES) {
        return true;
      }
      const children = (node as { children?: unknown } | null)?.children;
      if (Array.isArray(children) && children.length) {
        stack.push([children, depth + 1]);
      }
    }
  }
  return false;
}

function parseWith<TSchema extends v.GenericSchema>(
  schema: TSchema,
  value: unknown,
  treeField: 'tree' | 'payload'
): v.InferOutput<TSchema> | null {
  if (exceedsTreeLimits(value, treeField)) {
    return null;
  }
  const result = v.safeParse(schema, value);
  return result.success ? result.output : null;
}

export function parsePageWindowMessage(value: unknown): PageWindowMessage | null {
  return parseWith(PageWindowMessageSchema, value, 'tree');
}

export function parseExtensionMessage(value: unknown): ExtensionMessage | null {
  return parseWith(ExtensionMessageSchema, value, 'payload');
}
