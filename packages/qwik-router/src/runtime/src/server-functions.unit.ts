import { describe, expect, expectTypeOf, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  asyncRequestStore: undefined as { getStore: () => unknown } | undefined,
}));

vi.mock('../../middleware/request-handler/async-request-store', () => ({
  get _asyncRequestStore() {
    return mocks.asyncRequestStore;
  },
}));

import type { ComputedSignal } from '@qwik.dev/core';
import * as z from 'zod';
import { routeLoader$ } from './route-loaders';
import {
  getRequestEvent,
  readServerFunctionResponse,
  routeAction$,
  server$,
  validator$,
} from './server-functions';
import type { RequestEventBase, ValidatorErrorType } from './types';

describe('types', () => {
  test('getRequestEvent returns undefined when no async request store exists', () => {
    mocks.asyncRequestStore = undefined;

    expect(getRequestEvent()).toBeUndefined();
  });

  test('getRequestEvent returns current request from async request store', () => {
    const requestEvent = { method: 'GET', url: new URL('http://localhost/') } as any;

    mocks.asyncRequestStore = {
      getStore: vi.fn(() => requestEvent),
    };

    expect(getRequestEvent()).toBe(requestEvent);
  });

  test('loader signals are computed signals', () => () => {
    const data = routeLoader$(() => 1)();
    expectTypeOf(data).toMatchTypeOf<ComputedSignal<number>>();
    expectTypeOf(data.invalidate).toBeCallableWith({ reason: 'refresh' });
  });

  test('matching', () => () => {
    const foo = () => server$(() => 'hello');

    expectTypeOf(foo).not.toBeAny();
    expectTypeOf(foo).returns.toMatchTypeOf<() => Promise<string>>();
    expectTypeOf(foo).returns.toMatchTypeOf<(sig: AbortSignal) => Promise<string>>();
    expectTypeOf(foo).returns.not.toMatchTypeOf<(meep: boolean) => Promise<string>>();
  });

  test('matching with args', () => () => {
    const foo = () => server$((name: string) => 'hello ' + name);

    expectTypeOf(foo).not.toBeAny();
    expectTypeOf(foo).returns.toMatchTypeOf<(name: string) => Promise<string>>();
    expectTypeOf(foo).returns.toMatchTypeOf<(sig: AbortSignal, name: string) => Promise<string>>();
    expectTypeOf(foo).returns.not.toMatchTypeOf<(meep: boolean) => Promise<string>>();
  });

  test('inferring', () => () => {
    const callIt = () =>
      server$(function () {
        expectTypeOf(this).not.toBeAny();
        expectTypeOf(this).toMatchTypeOf<RequestEventBase>();
        return this;
      })();

    expectTypeOf(callIt).not.toBeAny();
    expectTypeOf(callIt).returns.toMatchTypeOf<Promise<RequestEventBase>>();

    const serverGetSourceSnippet = server$(async function (
      publicApiKey: string,
      symbolHash: string
    ) {
      return {
        fullName: 'fullName',
        count: 5,
        origin: 'origin',
        originUrl: 'url',
        source: 'source',
      };
    });
    expectTypeOf(serverGetSourceSnippet).not.toBeAny();
    expectTypeOf(serverGetSourceSnippet('hi', 'there')).toEqualTypeOf<
      Promise<{
        fullName: string;
        count: number;
        origin: string;
        originUrl: string;
        source: string;
      }>
    >();
    expectTypeOf(serverGetSourceSnippet(new AbortController().signal, 'hi', 'there')).toEqualTypeOf<
      Promise<{
        fullName: string;
        count: number;
        origin: string;
        originUrl: string;
        source: string;
      }>
    >();
  });

  test('routeAction$ accepts invalidate without validators', () => () => {
    const useData = routeLoader$(() => ({ ok: true }));
    const useAction = routeAction$((form) => form, { invalidate: [useData] });

    expectTypeOf(useAction).not.toBeAny();
  });

  test("a loader's `validation` option types the validator's failure: the same type as a validator passed as an argument", () =>
    () => {
      const secretValidator = validator$((ev) =>
        ev.query.get('secret') === '123'
          ? { success: true }
          : { success: false, error: { validationFailReason: 'Secret not found' } }
      );
      const useArgument = routeLoader$(() => ({ pet: 'guinea pig' }), secretValidator);
      const useOption = routeLoader$(() => ({ pet: 'guinea pig' }), {
        validation: [secretValidator],
      });

      expectTypeOf(useOption).toEqualTypeOf(useArgument);
      expectTypeOf(useOption().value.validationFailReason).toEqualTypeOf<string | undefined>();
    });

  test("a loader's `validation` option keeps a nullable result: `.value` can still be `null`", () =>
    () => {
      const secretValidator = validator$((ev) =>
        ev.query.get('secret') === '123'
          ? { success: true }
          : { success: false, error: { validationFailReason: 'Secret not found' } }
      );
      const useNullable = routeLoader$(() => null, { validation: [secretValidator] });

      expectTypeOf(useNullable().value).extract<null>().toEqualTypeOf<null>();
    });

  test("a loader's empty `validation` list adds no failure type: `.value.pet` stays a `string`", () =>
    () => {
      const useEmpty = routeLoader$(() => ({ pet: 'guinea pig' }), { validation: [] });

      expectTypeOf(useEmpty().value.pet).toEqualTypeOf<string>();
    });

  test('easy zod type', () => () => {
    const zodSchema = z.object({
      username: z.string(),
      password: z.string(),
    });
    type ErrorType = ValidatorErrorType<z.infer<typeof zodSchema>>['fieldErrors'];

    expectTypeOf<ErrorType>().toEqualTypeOf<{
      username?: string;
      password?: string;
    }>();
  });

  test('array zod type with string', () => () => {
    const zodSchema = z.object({
      arrayWithStrings: z.array(z.string()),
    });
    type ErrorType = ValidatorErrorType<z.infer<typeof zodSchema>>['fieldErrors'];

    expectTypeOf<ErrorType>().toEqualTypeOf<{
      ['arrayWithStrings[]']?: string[];
    }>();
  });

  test('array zod type with object', () => () => {
    const zodSchema = z.object({
      persons: z.array(
        z.object({
          name: z.string(),
          age: z.number(),
        })
      ),
    });
    type ErrorType = ValidatorErrorType<z.infer<typeof zodSchema>>['fieldErrors'];

    expectTypeOf<ErrorType>().toEqualTypeOf<{
      'persons[]'?: string[];
      'persons[].name'?: string[];
      'persons[].age'?: string[];
    }>();
  });

  test('Complex zod type', () => () => {
    const BaseUserSchema = z.object({
      id: z.string().uuid(),
      username: z.string().min(3).max(20),
      email: z.string().email(),
      createdAt: z.date().default(new Date()),
      isActive: z.boolean().default(true),
      someAnyType: z.any(),
      roles: z.array(z.enum(['user', 'admin', 'moderator'])).default(['user']),
      preferences: z
        .object({
          theme: z.enum(['light', 'dark']).default('light'),
          notifications: z.boolean().default(true),
        })
        .optional(),
    });

    // Schema for an Admin user with additional fields
    const AdminUserSchema = BaseUserSchema.extend({
      adminSince: z.date(),
      permissions: z.array(z.string()),
    }).refine((data) => data.roles.includes('admin'), {
      message: 'Admin role must be included in roles',
    });

    // Schema for a Moderator user with additional fields
    const ModeratorUserSchema = BaseUserSchema.extend({
      moderatedSections: z.array(z.string()),
    }).refine((data) => data.roles.includes('moderator'), {
      message: 'Moderator role must be included in roles',
    });

    // Union of all user types
    const UserSchema = z.union([AdminUserSchema, ModeratorUserSchema, BaseUserSchema]);

    type ErrorType = ValidatorErrorType<z.infer<typeof UserSchema>>['fieldErrors'];
    type EqualType = {
      username?: string;
      id?: string;
      email?: string;
      isActive?: string;
      preferences?: string;
      'roles[]'?: string[];
      'permissions[]'?: string[];
      'moderatedSections[]'?: string[];
    };

    expectTypeOf<ErrorType>().toEqualTypeOf<EqualType>();

    expectTypeOf<ErrorType>().not.toEqualTypeOf<{
      someAnyType?: string;
    }>();
  });
});

describe('readServerFunctionResponse', () => {
  const read = (body: string, contentType: string, status = 200) =>
    readServerFunctionResponse(
      new Response(body, { status, headers: { 'Content-Type': contentType } }),
      undefined
    );

  test('rejects when the response is an HTML page', async () => {
    await expect(read('<html></html>', 'text/html; charset=utf-8')).rejects.toThrow(
      'server$ got an unexpected response: 200 text/html; charset=utf-8'
    );
    await expect(read('<html></html>', 'text/html')).rejects.toThrow(
      'server$ got an unexpected response'
    );
  });

  test('accepts content types with parameters', async () => {
    await expect(read('{"a":1}', 'application/json; charset=utf-8')).resolves.toEqual({ a: 1 });
    await expect(read('hello', 'text/plain; charset=utf-8')).resolves.toBe('hello');
    await expect(read('denied', 'text/plain; charset=utf-8', 401)).rejects.toBe('denied');
    await expect(read('{"a":1}', 'Application/JSON')).resolves.toEqual({ a: 1 });
  });
});
