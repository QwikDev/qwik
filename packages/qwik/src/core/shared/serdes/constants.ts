import { NEEDS_COMPUTATION, STORE_ALL_PROPS } from '../../reactive-primitives/types';
import { _UNINITIALIZED } from '../utils/constants';
import { EMPTY_ARRAY, EMPTY_OBJ } from '../utils/flyweight';
// Keep last
import { Slot } from '../jsx/slot.public';
import { Fragment } from '../jsx/jsx-runtime';
import { qwikSymbol } from '../singletons';

/**
 * Used to represent an undefined value that must be serialized
 *
 * @internal
 */
export const explicitUndefined: unique symbol = /*#__PURE__*/ qwikSymbol('undefined');
/** @internal */
export const EMPTY_OBJECT_PAYLOAD = 0;

export const enum Constants {
  Undefined,
  Null,
  True,
  False,
  EmptyString,
  EMPTY_ARRAY,
  EMPTY_OBJ,
  NEEDS_COMPUTATION,
  STORE_ALL_PROPS,
  UNINITIALIZED,
  Slot,
  Fragment,
  NaN,
  PositiveInfinity,
  NegativeInfinity,
  MaxSafeInt,
  // used for close fragment
  AlmostMaxSafeInt,
  MinSafeInt,
  Colon,
  Dot,
  Id,
  Ref,
}

// Used for allocate, make sure they are in sync with Constants
export const _constants = [
  undefined,
  null,
  true,
  false,
  '',
  EMPTY_ARRAY,
  EMPTY_OBJ,
  NEEDS_COMPUTATION,
  STORE_ALL_PROPS,
  _UNINITIALIZED,
  Slot,
  Fragment,
  NaN,
  Infinity,
  -Infinity,
  Number.MAX_SAFE_INTEGER,
  Number.MAX_SAFE_INTEGER - 1,
  Number.MIN_SAFE_INTEGER,
  ':',
  '.',
  'id',
  'ref',
] as const;

// Used for dumpState, make sure they are in sync with Constants
export const _constantNames = [
  'undefined',
  'null',
  'true',
  'false',
  "''",
  'EMPTY_ARRAY',
  'EMPTY_OBJ',
  'NEEDS_COMPUTATION',
  'STORE_ALL_PROPS',
  '_UNINITIALIZED',
  'Slot',
  'Fragment',
  'NaN',
  'Infinity',
  '-Infinity',
  'MAX_SAFE_INTEGER',
  'MAX_SAFE_INTEGER-1',
  'MIN_SAFE_INTEGER',
  "':'",
  "'.'",
  "'id'",
  "'ref'",
] as const;

export const enum TypeIds {
  Plain,
  RootRef,
  ForwardRef,
  /** Undefined, null, true, false, NaN, +Inf, -Inf, Slot, Fragment */
  Constant,
  Array,
  Object,
  URL,
  Date,
  Regex,
  QRL,
  /// ^ single-digit types ^
  VNode,
  RefVNode,
  BigInt,
  URLSearchParams,
  ForwardRefs,
  TemporalDuration,
  TemporalInstant,
  TemporalPlainDate,
  TemporalPlainDateTime,
  TemporalPlainMonthDay,
  TemporalPlainTime,
  TemporalPlainYearMonth,
  TemporalZonedDateTime,
  /// All types below will be inflate()d
  Error,
  Promise,
  Set,
  Map,
  Uint8Array,
  Task,
  Component,
  Signal,
  WrappedSignal,
  ComputedSignal,
  AsyncSignal,
  SerializerSignal,
  Store,
  FormData,
  JSXNode,
  PropsProxy,
  SubscriptionData,
  EffectSubscription,
  SubscriptionPatch,
  SubscriptionDataConstTrue,
  SubscriptionDataConstFalse,
  EffectSubscriptionNoData,
}

const PLAIN_DATA_TYPES = /*#__PURE__*/ new Set<TypeIds>([
  TypeIds.Plain,
  TypeIds.Constant,
  TypeIds.Array,
  TypeIds.Object,
  TypeIds.URL,
  TypeIds.Date,
  TypeIds.Regex,
  TypeIds.BigInt,
  TypeIds.URLSearchParams,
  TypeIds.TemporalDuration,
  TypeIds.TemporalInstant,
  TypeIds.TemporalPlainDate,
  TypeIds.TemporalPlainDateTime,
  TypeIds.TemporalPlainMonthDay,
  TypeIds.TemporalPlainTime,
  TypeIds.TemporalPlainYearMonth,
  TypeIds.TemporalZonedDateTime,
  TypeIds.Error,
  TypeIds.Promise,
  TypeIds.Set,
  TypeIds.Map,
  TypeIds.Uint8Array,
  TypeIds.FormData,
]);

export const isPlainDataType = (typeId: TypeIds): boolean => PLAIN_DATA_TYPES.has(typeId);

export const ownerItemIndex = (typeId: TypeIds): number => {
  switch (typeId) {
    case TypeIds.ComputedSignal:
    case TypeIds.SerializerSignal:
      return 3;
    case TypeIds.AsyncSignal:
      return 9;
    default:
      return -1;
  }
};

// Used for dumpState, make sure they are in sync with TypeIds
export const _typeIdNames = [
  'Plain',
  'RootRef',
  'ForwardRef',
  'Constant',
  'Array',
  'Object',
  'URL',
  'Date',
  'Regex',
  'QRL',
  'VNode',
  'RefVNode',
  'BigInt',
  'URLSearchParams',
  'ForwardRefs',
  'TemporalDuration',
  'TemporalInstant',
  'TemporalPlainDate',
  'TemporalPlainDateTime',
  'TemporalPlainMonthDay',
  'TemporalPlainTime',
  'TemporalPlainYearMonth',
  'TemporalZonedDateTime',
  'Error',
  'Promise',
  'Set',
  'Map',
  'Uint8Array',
  'Task',
  'Component',
  'Signal',
  'WrappedSignal',
  'ComputedSignal',
  'AsyncSignal',
  'SerializerSignal',
  'Store',
  'FormData',
  'JSXNode',
  'PropsProxy',
  'SubscriptionData',
  'EffectSubscription',
  'SubscriptionPatch',
  'SubscriptionDataConstTrue',
  'SubscriptionDataConstFalse',
  'EffectSubscriptionNoData',
];

// Decimal BigInt parsing is super-linear, so bound untrusted payload size.
/** @internal */
export const BIGINT_PAYLOAD_REGEXP = /^-?\d{1,1000}$/;
