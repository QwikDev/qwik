import { assert, describe, test, vi } from 'vitest';
import { getLayoutKeys, getNewLayoutKeys, loadRoute, matchRouteTree } from './routing';
import type { MenuModuleLoader, ModuleLoader, RouteData } from './types';

// A minimal sync module loader for testing.
// Using a factory ensures each test gets a fresh loader to avoid MODULE_CACHE collisions.
const makeLoader = (): ModuleLoader => {
  const mod = { default: {} };
  return () => mod as any;
};

/**
 * Build a RouteData trie from a URL pattern like `/stuff/[param]` or `/[...rest]`. Each `[name]`
 * becomes a `_W` node and each `[...name]` becomes a `_A` node in the trie, with `_P` set to the
 * param name. Supports infix params like `pre[name]post`.
 */
function buildTree(pattern: string, loader = makeLoader()): RouteData {
  const parts = pattern
    .replace(/^\/|\/$/g, '')
    .split('/')
    .filter((p) => p.length > 0);
  const root: RouteData = {};

  if (parts.length === 0) {
    root._I = loader;
    return root;
  }

  let node: RouteData = root;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isLast = i === parts.length - 1;

    let key: string;
    let paramName: string | undefined;
    let prefix: string | undefined;
    let suffix: string | undefined;

    const restMatch = /^\[\.\.\.(\w+)\]$/.exec(part);
    const infixMatch = restMatch ? null : /^(.*?)\[(\w+)\](.*?)$/.exec(part);

    if (restMatch) {
      key = '_A';
      paramName = restMatch[1];
    } else if (infixMatch) {
      key = '_W';
      paramName = infixMatch[2];
      prefix = infixMatch[1] || undefined;
      suffix = infixMatch[3] || undefined;
    } else {
      key = part.toLowerCase();
    }

    if (!node[key]) {
      (node[key] as RouteData) = {};
    }
    const child = node[key] as RouteData;
    if (paramName) {
      child._P = paramName;
    }
    if (prefix) {
      child._0 = prefix;
    }
    if (suffix) {
      child._9 = suffix;
    }
    if (isLast) {
      child._I = loader;
    }
    node = child;
  }

  return root;
}

// ─── Route matching tests ─────────────────────────────────────────────────────

const routeTests: Array<{
  pattern: string;
  pathname: string;
  result: Record<string, string>;
}> = [
  {
    pattern: '/stuff/[param]',
    pathname: '/stuff/thing',
    result: { param: 'thing' },
  },
  {
    pattern: '/stuff/[param]',
    pathname: '/stuff/thing/',
    result: { param: 'thing' },
  },
  {
    pattern: '/stuff/[...param]',
    pathname: '/stuff/a/b/c/',
    result: { param: 'a/b/c' },
  },
  {
    pattern: '/stuff/[...param]',
    pathname: '/stuff/a/b/c',
    result: { param: 'a/b/c' },
  },
  {
    pattern: '/stuff/[...param]',
    pathname: '/stuff/',
    result: { param: '' },
  },
  {
    pattern: '/stuff/[...param]',
    pathname: '/stuff',
    result: { param: '' },
  },
  {
    pattern: '/[...param]',
    pathname: '/thing/',
    result: { param: 'thing' },
  },
  {
    pattern: '/[...param]',
    pathname: '/thing',
    result: { param: 'thing' },
  },
  {
    pattern: '/xyz/[...param]',
    pathname: '/xyz/abc.dot',
    result: { param: 'abc.dot' },
  },
  {
    pattern: '/[...param]',
    pathname: '/abc.dot',
    result: { param: 'abc.dot' },
  },
  {
    pattern: '/[param]',
    pathname: '/abc.dot',
    result: { param: 'abc.dot' },
  },
  {
    pattern: '/xyz/[param]',
    pathname: '/xyz/abc.dot',
    result: { param: 'abc.dot' },
  },
];

describe('loadRoute — pattern matching', () => {
  for (const t of routeTests) {
    test(`${t.pattern} matches ${t.pathname}`, async () => {
      const routes = buildTree(t.pattern);
      const result = await loadRoute(routes, false, t.pathname);
      assert.isFalse(result.$notFound$, `Expected a match for ${t.pathname}`);
      assert.deepEqual(result.$params$, t.result);
    });
  }
});

// ─── Infix param tests ────────────────────────────────────────────────────────

describe('loadRoute — infix params', () => {
  test('pre[slug]post matches preHELLOpost', async () => {
    const routes = buildTree('/a/pre[slug]post');
    const result = await loadRoute(routes, false, '/a/preHELLOpost');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { slug: 'HELLO' });
  });

  test('pre[slug]post does not match empty value', async () => {
    const routes = buildTree('/a/pre[slug]post');
    const result = await loadRoute(routes, false, '/a/prepost');
    assert.isTrue(result.$notFound$);
  });

  test('[slug].json matches foo.json (suffix only)', async () => {
    const routes = buildTree('/api/[slug].json');
    const result = await loadRoute(routes, false, '/api/foo.json');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { slug: 'foo' });
  });

  test('prefix-only: img_[id] matches img_123', async () => {
    const routes = buildTree('/files/img_[id]');
    const result = await loadRoute(routes, false, '/files/img_123');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { id: '123' });
  });

  test('infix routeName is reconstructed correctly', async () => {
    const routes = buildTree('/a/pre[slug]post');
    const result = await loadRoute(routes, false, '/a/preVALUEpost');
    assert.equal(result.$routeName$, '/a/pre[slug]post');
  });

  test('infix is case-insensitive for prefix/suffix', async () => {
    const routes = buildTree('/a/Pre[slug]Post');
    const result = await loadRoute(routes, false, '/a/preVALUEpost');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { slug: 'VALUE' });
  });
});

// ─── Additional trie behaviour ─────────────────────────────────────────────────

test('loadRoute — exact static match', async () => {
  const routes = buildTree('/blog/posts');
  const result = await loadRoute(routes, false, '/blog/posts');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, {});
});

test('loadRoute — case-insensitive exact match', async () => {
  const routes = buildTree('/Blog/Posts');
  const result = await loadRoute(routes, false, '/BLOG/POSTS');
  assert.isFalse(result.$notFound$);
});

test('loadRoute — no match returns notFound=true', async () => {
  const routes = buildTree('/blog');
  const result = await loadRoute(routes, false, '/news');
  assert.isTrue(result.$notFound$);
});

test('loadRoute — root route matches /', async () => {
  const routes = buildTree('/');
  const result = await loadRoute(routes, false, '/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, {});
});

test('loadRoute — loader paths are replaced by deeper matches', async () => {
  const routes: RouteData = {
    _R: ['shared-loader'],
    products: {
      _W: {
        _P: 'id',
        _R: ['shared-loader'],
        view: {
          _I: makeLoader(),
        },
      },
    },
  };

  const result = await loadRoute(routes, false, '/products/123/view');

  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, {
    'shared-loader': '/products/123/',
  });
});

test('loadRoute — child routes inherit layout loaders but not parent page loaders', async () => {
  const routes: RouteData = {
    _R: ['plugin-loader'],
    a: {
      _L: makeLoader(),
      _I: makeLoader(),
      _R: ['layout-loader'],
      _D: ['parent-loader'],
      child: { _I: makeLoader(), _D: ['child-loader'] },
      _W: { _P: 'id', _I: makeLoader(), _D: ['dynamic-loader'] },
    },
  };

  for (const [path, id] of [
    ['/a/', 'parent-loader'],
    ['/a/child/', 'child-loader'],
    ['/a/42/', 'dynamic-loader'],
  ]) {
    const result = await loadRoute(routes, false, path);
    assert.deepEqual(result.$loaderPaths$, {
      'plugin-loader': '/',
      'layout-loader': '/a/',
      [id]: path,
    });
  }
});

for (const sibling of ['dynamic', 'static']) {
  test(`loadRoute — group loader paths avoid a ${sibling} sibling route`, async () => {
    const groupLayout = makeLoader();
    const area: RouteData = {
      page: { _I: makeLoader() },
      other: { _I: makeLoader() },
    };
    const routes: RouteData = {
      k: {
        _M: [{ _L: groupLayout, _R: ['group'], area }],
        ...(sibling === 'dynamic'
          ? { _W: { _P: 'x', _I: makeLoader() } }
          : { area: { _I: makeLoader() } }),
      },
    };

    for (const page of ['page', 'other']) {
      const pathname = `/k/area/${page}/`;
      const result = await loadRoute(routes, false, pathname);
      assert.isFalse(result.$notFound$);
      assert.deepEqual(result.$loaderPaths$, { group: pathname });
      assert.deepEqual(result.$loaderParams$, { group: {} });
      const endpoint = await loadRoute(routes, false, result.$loaderPaths$!.group);
      assert.include(endpoint.$mods$, groupLayout());
    }
  });
}

test('loadRoute — loaders sharing an endpoint are checked independently', async () => {
  for (const hashes of [
    ['shared', 'group'],
    ['group', 'shared'],
  ]) {
    const routes: RouteData = {
      k: {
        _M: [
          {
            _L: makeLoader(),
            _R: hashes,
            area: { page: { _I: makeLoader() } },
          },
        ],
        _W: { _P: 'x', _L: makeLoader(), _R: ['shared'], _I: makeLoader() },
      },
    };

    const result = await loadRoute(routes, false, '/k/area/page/');

    assert.deepEqual(result.$loaderPaths$, {
      shared: '/k/area/',
      group: '/k/area/page/',
    });
  }
});

test('loadRoute — group loaders keep a shared endpoint that serves the layout', async () => {
  const routes: RouteData = {
    k: {
      _M: [
        {
          _L: makeLoader(),
          _R: ['group'],
          area: {
            _I: makeLoader(),
            page: { _I: makeLoader() },
            other: { _I: makeLoader() },
          },
        },
      ],
      _W: { _P: 'x', _I: makeLoader() },
    },
  };

  for (const page of ['page', 'other']) {
    const result = await loadRoute(routes, false, `/k/area/${page}/`);
    assert.deepEqual(result.$loaderPaths$, { group: '/k/area/' });
    const endpoint = await loadRoute(routes, false, result.$loaderPaths$!.group);
    assert.include(endpoint.$loaders$!, 'group');
  }
});

test('loadRoute — sibling-owned group loader endpoints fall back to canonical casing', async () => {
  const groupLayout = makeLoader();
  const routes: RouteData = {
    k: {
      _M: [
        {
          _L: groupLayout,
          _R: ['group'],
          area: {
            _C: 'Area',
            page: { _C: 'Page', _I: makeLoader() },
          },
        },
      ],
      _W: { _P: 'x', _I: makeLoader() },
    },
  };

  const result = await loadRoute(routes, false, '/k/area/page/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { group: '/k/Area/Page/' });
  const endpoint = await loadRoute(routes, false, result.$loaderPaths$!.group);
  assert.include(endpoint.$loaders$!, 'group');
  assert.include(endpoint.$mods$, groupLayout());
});

for (const id of ['100%', '%20', 'a/b', 'hello world', 'żółć']) {
  test(`loadRoute — loader paths preserve encoded segments for ${id}`, async () => {
    const routes: RouteData = {
      products: {
        _W: {
          _P: 'id',
          _L: makeLoader(),
          _R: ['product'],
          _I: makeLoader(),
          view: { _I: makeLoader() },
        },
      },
    };
    const loaderPath = `/products/${encodeURIComponent(id)}/`;
    const result = await loadRoute(routes, false, `${loaderPath}view/`);

    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { id });
    assert.deepEqual(result.$loaderPaths$, { product: loaderPath });
    const endpoint = await loadRoute(routes, false, result.$loaderPaths$!.product);
    assert.isFalse(endpoint.$notFound$);
    assert.deepEqual(endpoint.$params$, { id });
  });
}

test('loadRoute — loader params match each loader path', async () => {
  const routes: RouteData = {
    _R: ['root-loader'],
    _W: {
      _P: 'tenantSlug',
      _R: ['tenant-loader'],
      agents: {
        _W: {
          _P: 'agentId',
          _R: ['agent-loader'],
          view: {
            _I: makeLoader(),
            _D: ['page-loader'],
          },
        },
      },
    },
  };

  const result = await loadRoute(routes, false, '/acme/agents/42/view');

  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderParams$, {
    'root-loader': {},
    'tenant-loader': { tenantSlug: 'acme' },
    'agent-loader': { tenantSlug: 'acme', agentId: '42' },
    'page-loader': { tenantSlug: 'acme', agentId: '42' },
  });
});

test('loadRoute — miss renders the nearest _4 inside gathered layouts', async () => {
  const rootLayout = { default: () => 'layout' };
  const notFound = { default: () => 'not-found' };
  const routes: RouteData = {
    _L: () => rootLayout as any,
    _4: () => notFound as any,
    blog: buildTree('/blog'),
  };
  const result = await loadRoute(routes, false, '/does-not-exist');
  assert.isTrue(result.$notFound$);
  // Gathered root layout + the 404 module, no wrapper.
  assert.deepEqual(result.$mods$, [rootLayout, notFound]);
});

test('loadRoute — miss renders _4; _E remains the thrown-error loader', async () => {
  const errorSentinel = { default: () => 'error-handler' };
  const notFoundSentinel = { default: () => '404-handler' };
  const errorLoader: ModuleLoader = () => errorSentinel as any;
  const notFoundLoader: ModuleLoader = () => notFoundSentinel as any;
  const routes: RouteData = {
    _E: errorLoader,
    _4: notFoundLoader,
    blog: buildTree('/blog'),
  };
  const result = await loadRoute(routes, false, '/does-not-exist');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [notFoundSentinel]);
  // $errorLoader$ is the thrown-error chain; here _E has no layouts, so just the boundary.
  assert.deepEqual(result.$errorLoader$, [errorLoader]);
});

test('loadRoute — deeper _4 wins and renders in its own layouts', async () => {
  const rootLayout = { default: () => 'root-layout' };
  const blogLayout = { default: () => 'blog-layout' };
  const blogNotFound = { default: () => 'blog-404' };
  const routes: RouteData = {
    _L: () => rootLayout as any,
    _4: () => ({ default: () => 'root-404' }) as any,
    blog: {
      _L: () => blogLayout as any,
      _4: () => blogNotFound as any,
      _W: { _P: 'slug', _I: makeLoader() },
    },
  };
  // /blog/missing/extra dead-ends under blog; blog's _4 renders in its own [root, blog] layouts.
  const result = await loadRoute(routes, false, '/blog/missing/extra');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [rootLayout, blogLayout, blogNotFound]);
});

test('loadRoute — a bare _4 renders in its own layouts, not a deeper sibling layout', async () => {
  // Root 404; /blog has its own layout. A miss under /blog renders the root 404 in the root layout
  // only — never wrapped in /blog's layout, which the root 404 is not nested under.
  const rootLayout = { default: () => 'root-layout' };
  const blogLayout = { default: () => 'blog-layout' };
  const root404 = { default: () => 'root-404' };
  const routes: RouteData = {
    _L: () => rootLayout as any,
    _4: () => root404 as any,
    blog: { _L: () => blogLayout as any },
  };
  const result = await loadRoute(routes, false, '/blog/nonexistent');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [rootLayout, root404]);
});

test('loadRoute — a mid-tree _4 excludes layouts from directories deeper than itself', async () => {
  const rootLayout = { default: () => 'root-layout' };
  const aLayout = { default: () => 'a-layout' };
  const bLayout = { default: () => 'b-layout' };
  const a404 = { default: () => 'a-404' };
  const routes: RouteData = {
    _L: () => rootLayout as any,
    a: {
      _L: () => aLayout as any,
      _4: () => a404 as any,
      b: { _L: () => bLayout as any },
    },
  };
  // /a/b/missing dead-ends under b; the nearest 404 (a's) renders in [root, a] — never b's layout.
  const result = await loadRoute(routes, false, '/a/b/missing');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [rootLayout, aLayout, a404]);
});

test('loadRoute — miss with no layouts renders just the 404 module', async () => {
  const sentinel = { default: () => 'not-found' };
  const routes: RouteData = {
    _4: () => sentinel as any,
  };
  const result = await loadRoute(routes, false, '/anything');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [sentinel]);
});

test('loadRoute — miss falls back to _E when there is no _4', async () => {
  const errorSentinel = { default: () => 'error-handler' };
  const errorLoader: ModuleLoader = () => errorSentinel as any;
  const routes: RouteData = {
    _E: errorLoader,
    blog: buildTree('/blog'),
  };
  const result = await loadRoute(routes, false, '/does-not-exist');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [errorSentinel]);
  assert.deepEqual(result.$errorLoader$, [errorLoader]);
});

test('loadRoute — an override-chain _4 (404@layout / 404!) is used as-is, ignoring gathered _L', async () => {
  const gatheredLayout = makeLoader();
  const pickedLayout = { default: () => 'picked' };
  const notFound = { default: () => 'not-found' };
  const routes: RouteData = {
    _L: gatheredLayout,
    // _4 as an override array: the complete chain, so the gathered root _L is not prepended.
    _4: [() => pickedLayout as any, () => notFound as any],
  };
  const result = await loadRoute(routes, false, '/missing');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [pickedLayout, notFound]);
});

test('loadRoute — a 404 inside a pathless root group is found on a top-level miss', async () => {
  // routes/(app)/{layout,index,404}.tsx → the 404 lives in root._M[0]._4, not root._4. A top-level
  // miss that never descends into the group must still render it, wrapped in the group's layout.
  const appLayout = { default: () => 'app-layout' };
  const app404 = { default: () => 'app-404' };
  const routes: RouteData = {
    _M: [{ _L: () => appLayout as any, _4: () => app404 as any, _I: makeLoader() }],
  };
  const result = await loadRoute(routes, false, '/totally-missing');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [appLayout, app404]);
});

test('loadRoute — a 404 in a nested pathless group is recovered with all its group layouts', async () => {
  const aLayout = { default: () => 'a-layout' };
  const bLayout = { default: () => 'b-layout' };
  const nested404 = { default: () => 'nested-404' };
  const routes: RouteData = {
    _M: [
      { _L: () => aLayout as any, _M: [{ _L: () => bLayout as any, _4: () => nested404 as any }] },
    ],
  };
  const result = await loadRoute(routes, false, '/missing');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [aLayout, bLayout, nested404]);
});

test('loadRoute — a root-group 404 is found on a miss that dead-ends inside an ungrouped sibling', async () => {
  // routes/(app)/404.tsx (root group) + routes/blog/ (sibling OUTSIDE the group). A miss under /blog
  // dead-ends at `blog`, which has no group — but the (app) group is URL-transparent, so its 404 is
  // the root 404 and must still render. (Regression: recovery only searched the dead-end node.)
  const appLayout = { default: () => 'app-layout' };
  const app404 = { default: () => 'app-404' };
  const routes: RouteData = {
    _M: [{ _L: () => appLayout as any, _4: () => app404 as any, _I: makeLoader() }],
    blog: { _I: makeLoader() },
  };
  const result = await loadRoute(routes, false, '/blog/missing');
  assert.isTrue(result.$notFound$);
  assert.deepEqual(result.$mods$, [appLayout, app404]);
});

test('loadRoute — ErrorLoader passed through on matched routes', async () => {
  const errorSentinel = { default: () => 'error-handler' };
  const errorLoader: ModuleLoader = () => errorSentinel as any;
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _E: errorLoader,
    blog: {
      _I: pageLoader,
    },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$errorLoader$, [errorLoader]);
});

test('loadRoute — a bare _E renders in its gathered layouts on a throw', async () => {
  // No strip: $errorLoader$ is the boundary in its ancestor layouts, so the error renders in them.
  const rootLayout = { default: () => 'root-layout' };
  const errorMod = { default: () => 'error' };
  const rootLayoutLoader: ModuleLoader = () => rootLayout as any;
  const errorLoader: ModuleLoader = () => errorMod as any;
  const routes: RouteData = {
    _L: rootLayoutLoader,
    _E: errorLoader,
    blog: { _I: makeLoader() },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$errorLoader$, [rootLayoutLoader, errorLoader]);
});

test('loadRoute — an override _E (error!/error@x) is used as-is on a throw, ignoring gathered _L', async () => {
  const rootLayout = makeLoader();
  const errorMod = { default: () => 'error' };
  const errorLoader: ModuleLoader = () => errorMod as any;
  const routes: RouteData = {
    _L: rootLayout,
    // error! → override array with no layouts: rendered standalone, ignoring the gathered root _L.
    _E: [errorLoader],
    blog: { _I: makeLoader() },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$errorLoader$, [errorLoader]);
});

test("loadRoute — a [...rest] node's own _E is captured on an empty-rest match", async () => {
  // URL "/" matches [...rest] with an empty value via the node's own _A; the rest node's _E must
  // still be captured (regression: the direct-_A branch collected only _L/_N).
  const restLayout = { default: () => 'rest-layout' };
  const errorMod = { default: () => 'error' };
  const restLayoutLoader: ModuleLoader = () => restLayout as any;
  const errorLoader: ModuleLoader = () => errorMod as any;
  const routes: RouteData = {
    _A: { _P: 'rest', _I: makeLoader(), _L: restLayoutLoader, _E: errorLoader },
  };
  const result = await loadRoute(routes, false, '/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { rest: '' });
  assert.deepEqual(result.$errorLoader$, [restLayoutLoader, errorLoader]);
});

test('loadRoute — routeName is constructed from matched path parts', async () => {
  const routes = buildTree('/blog/[slug]');
  const result = await loadRoute(routes, false, '/blog/my-post');
  assert.isFalse(result.$notFound$);
  assert.equal(result.$routeName$, '/blog/[slug]');
});

test('loadRoute — rest param captures all remaining segments', async () => {
  const routes = buildTree('/docs/[...path]');
  const result = await loadRoute(routes, false, '/docs/a/b/c/d');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { path: 'a/b/c/d' });
});

// ─── Layout accumulation tests ──────────────────────────────────────────────────

test('loadRoute — _L accumulated from ancestors', async () => {
  const rootLayout = makeLoader();
  const blogLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _L: rootLayout,
    blog: {
      _L: blogLayout,
      _W: {
        _P: 'slug',
        _I: pageLoader,
      },
    },
  };
  const result = await loadRoute(routes, false, '/blog/my-post');
  assert.isFalse(result.$notFound$);
  // Should have rootLayout, blogLayout, pageLoader
  assert.equal(result.$mods$.length, 3);
});

test('loadRoute — _I array overrides gathered layouts', async () => {
  const rootLayout = makeLoader();
  const customLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _L: rootLayout,
    blog: {
      // _I as array = layout stop override, ignores gathered _L
      _I: [customLayout, pageLoader],
    },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  // Only the 2 loaders from the array, NOT rootLayout
  assert.equal(result.$mods$.length, 2);
});

// ─── Rewrite (_G) tests ────────────────────────────────────────────────────────

test('loadRoute — _G static rewrite resolves target loaders', async () => {
  const rootLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _L: rootLayout,
    about: {
      _I: pageLoader,
    },
    es: {
      'acerca-de': {
        _G: '/about/',
      },
    },
  };
  const result = await loadRoute(routes, false, '/es/acerca-de');
  assert.isFalse(result.$notFound$);
  // Should load rootLayout + pageLoader from the /about/ target
  assert.equal(result.$mods$.length, 2);
});

test('loadRoute — _G with params preserves captured params', async () => {
  const pageLoader = makeLoader();
  const routes: RouteData = {
    blog: {
      _W: {
        _P: 'slug',
        _I: pageLoader,
      },
    },
    es: {
      blog: {
        _W: {
          _P: 'slug',
          _G: '/blog/_W/',
        },
      },
    },
  };
  const result = await loadRoute(routes, false, '/es/blog/my-post');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { slug: 'my-post' });
});

test('loadRoute — _G empty string rewrite resolves prefix root to index', async () => {
  const rootLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _L: rootLayout,
    _M: [
      {
        _I: pageLoader,
      },
    ],
    en: {
      _G: '',
    },
    de: {
      _G: '',
    },
  };
  const resultEn = await loadRoute(routes, false, '/en');
  assert.isFalse(resultEn.$notFound$);
  assert.equal(resultEn.$mods$.length, 2); // rootLayout + pageLoader

  const resultDe = await loadRoute(routes, false, '/de');
  assert.isFalse(resultDe.$notFound$);
  assert.equal(resultDe.$mods$.length, 2);
});

test('loadRoute — _G target not found returns 404', async () => {
  const routes: RouteData = {
    es: {
      about: {
        _G: '/nonexistent/',
      },
    },
  };
  const result = await loadRoute(routes, false, '/es/about');
  assert.isTrue(result.$notFound$);
});

// ─── Group (_M) tests ───────────────────────────────────────────────────────────

test('loadRoute — _M group: index inside group matches root /', async () => {
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _I: pageLoader,
      },
    ],
  };
  const result = await loadRoute(routes, false, '/');
  assert.isFalse(result.$notFound$);
});

test('loadRoute — _M group: layout in group is NOT duplicated', async () => {
  const groupLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _L: groupLayout,
        _I: pageLoader,
      },
    ],
  };
  const result = await loadRoute(routes, false, '/');
  assert.isFalse(result.$notFound$);
  // Should have groupLayout + pageLoader = 2 modules, NOT 3 (no duplication)
  assert.equal(result.$mods$.length, 2);
});

test('loadRoute — _M group: child route found inside group', async () => {
  const groupLayout = makeLoader();
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _L: groupLayout,
        blog: {
          _I: pageLoader,
        },
      },
    ],
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  // groupLayout + pageLoader
  assert.equal(result.$mods$.length, 2);
});

// ─── Rest wildcard fallback tests ────────────────────────────────────────────────

test('loadRoute — _A fallback when _W matches but leads to dead end', async () => {
  const catchallLoader = makeLoader();
  const cityLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _A: { _P: 'catchall', _I: catchallLoader },
        _W: { _P: 'country', _W: { _P: 'city', _I: cityLoader } },
      },
    ],
  };
  // /catchall/ should match _A (rest wildcard), not _W (which needs 2 segments)
  const result = await loadRoute(routes, false, '/catchall');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { catchall: 'catchall' });
});

test('loadRoute — _W preferred over _A when full path matches', async () => {
  const catchallLoader = makeLoader();
  const cityLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _A: { _P: 'catchall', _I: catchallLoader },
        _W: { _P: 'country', _W: { _P: 'city', _I: cityLoader } },
      },
    ],
  };
  // /US/NYC should match _W chain (country/city), not _A
  const result = await loadRoute(routes, false, '/US/NYC');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { country: 'US', city: 'NYC' });
});

test('loadRoute — _A fallback with multi-segment rest value', async () => {
  const catchallLoader = makeLoader();
  const routes: RouteData = {
    _A: { _P: 'rest', _I: catchallLoader },
    _W: { _P: 'section', _W: { _P: 'slug' } }, // no _I on slug — dead end
  };
  // /blog/post/extra — _W matches but no _I, fallback to _A
  const result = await loadRoute(routes, false, '/blog/post/extra');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { rest: 'blog/post/extra' });
});

test('loadRoute matches the most specific complete infix sibling', async () => {
  const routes: RouteData = {
    _V: {
      '_V::-reviews': { _9: '-reviews', _P: 'review', _I: makeLoader(), all: { _I: makeLoader() } },
      '_V:featured-:-reviews': {
        _0: 'featured-',
        _9: '-reviews',
        _P: 'featuredReview',
        _I: makeLoader(),
      },
    },
    _W: { _P: 'product', _I: makeLoader() },
    'featured-camera-reviews': { _I: makeLoader() },
  };

  assert.deepEqual((await loadRoute(routes, false, '/featured-camera-reviews/')).$params$, {});
  assert.deepEqual((await loadRoute(routes, false, '/Featured-Lens-Reviews/')).$params$, {
    featuredReview: 'Lens',
  });
  assert.deepEqual((await loadRoute(routes, false, '/featured-lens-reviews/all/')).$params$, {
    review: 'featured-lens',
  });
  assert.deepEqual((await loadRoute(routes, false, '/featured-lens/')).$params$, {
    product: 'featured-lens',
  });
});

test('loadRoute preserves the target loader path for a rewritten infix route', async () => {
  const infix = { _9: '-reviews', _P: 'product' };
  const routes: RouteData = {
    _V: {
      '_V::-reviews': { ...infix, _L: makeLoader(), _R: ['reviews'], _I: makeLoader() },
    },
    de: { _V: { '_V::-reviews': { ...infix, _G: '_V::-reviews' } } },
  };

  const result = await loadRoute(routes, false, '/de/camera-reviews/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { product: 'camera' });
  assert.deepEqual(result.$loaderPaths$, { reviews: '/camera-reviews/' });
});

test('loadRoute — exact child dead end falls back to sibling _M catchall', async () => {
  const catchallLoader = makeLoader();
  const routes: RouteData = {
    _4: makeLoader(),
    _M: [
      {
        _A: { _P: 'catchall', _I: catchallLoader },
      },
    ],
    'loader-redirect': {
      source: {
        _I: makeLoader(),
      },
    },
  };

  const result = await loadRoute(routes, false, '/loader-redirect/notexist');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { catchall: 'loader-redirect/notexist' });
});

test('loadRoute — object prototype and metadata names are not static segments', async () => {
  const catchallLoader = makeLoader();
  const routes: RouteData = {
    _4: makeLoader(),
    _A: { _P: 'catchall', _I: catchallLoader },
  };

  for (const segment of ['constructor', '__proto__', 'toString', '_4']) {
    const result = await loadRoute(routes, false, `/${segment}`);
    assert.isFalse(result.$notFound$, segment);
    assert.deepEqual(result.$params$, { catchall: segment });
  }
});

// ─── Backtracking and specificity tests ──────────────────────────────────────────

test('loadRoute — a static prefix that dead-ends backtracks to a dynamic route in another group', async () => {
  // routes/(marketing)/pricing/index.tsx and routes/(app)/[a]/[b]/[c]/index.tsx.
  // /pricing/x/y must reach the dynamic route even though `pricing` matched first.
  const pricingLoader = makeLoader();
  const dynamicLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      { pricing: { _I: pricingLoader } },
      { _W: { _P: 'a', _W: { _P: 'b', _W: { _P: 'c', _I: dynamicLoader } } } },
    ],
  };
  const result = await loadRoute(routes, false, '/pricing/x/y');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { a: 'pricing', b: 'x', c: 'y' });
  assert.equal(result.$routeName$, '/[a]/[b]/[c]');
});

test('loadRoute — a later segment being static outranks an all-dynamic match', async () => {
  // [x]/static.xml beats [a]/[b] for /foo/static.xml, whichever group comes first.
  const staticLoader = makeLoader();
  const dynamicLoader = makeLoader();
  const staticGroup = { _W: { _P: 'x', 'static.xml': { _I: staticLoader } } };
  const dynamicGroup = { _W: { _P: 'a', _W: { _P: 'b', _I: dynamicLoader } } };

  for (const groups of [
    [staticGroup, dynamicGroup],
    [dynamicGroup, staticGroup],
  ]) {
    const result = await loadRoute({ _M: groups }, false, '/foo/static.xml');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { x: 'foo' });
    assert.equal(result.$routeName$, '/[x]/static.xml');
  }
});

test('loadRoute — a static prefix that dead-ends falls back to a catchall at any depth', async () => {
  // A catch-all takes the URL whether it sits at the root or behind a [param].
  const pricing = { pricing: { _I: makeLoader() } };
  const rootRest = { _A: { _P: 'rest', _I: makeLoader() } };
  const paramRest = { _W: { _P: 'a', _A: { _P: 'rest', _I: makeLoader() } } };

  const rootResult = await loadRoute({ _M: [pricing, rootRest] }, false, '/pricing/x');
  assert.isFalse(rootResult.$notFound$);
  assert.deepEqual(rootResult.$params$, { rest: 'pricing/x' });

  const paramResult = await loadRoute({ _M: [pricing, paramRest] }, false, '/pricing/x');
  assert.isFalse(paramResult.$notFound$);
  assert.deepEqual(paramResult.$params$, { a: 'pricing', rest: 'x' });

  // With both, the [param] outranks the catch-all at the first segment.
  const bothResult = await loadRoute({ _M: [pricing, rootRest, paramRest] }, false, '/pricing/x');
  assert.equal(bothResult.$routeName$, '/[a]/[...rest]');
});

test('loadRoute — a static segment in a later group outranks a [param] in an earlier one', async () => {
  const routes: RouteData = {
    _M: [{ _W: { _P: 'slug', _I: makeLoader() } }, { about: { _I: makeLoader() } }],
  };
  const result = await loadRoute(routes, false, '/about');
  assert.deepEqual(result.$params$, {});
  assert.equal(result.$routeName$, '/about');
});

test('loadRoute — a catchall without a page does not match', async () => {
  // `x/[...rest]` would outrank `[a]/[b]`, but it only has a layout.
  const routes: RouteData = {
    x: { _A: { _P: 'rest', _L: makeLoader() } },
    _W: { _P: 'a', _W: { _P: 'b', _I: makeLoader() } },
  };
  const result = await loadRoute(routes, false, '/x/y');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { a: 'x', b: 'y' });
});

// ─── Rest params followed by more segments ───────────────────────────────────────

describe('loadRoute — [...rest] followed by more segments', () => {
  // routes/[...path]/index.tsx and routes/[...path]/product/[id]/index.tsx: category pages for
  // any path, with product pages below each of them.
  const makeRoutes = (): RouteData => ({
    _A: {
      _P: 'path',
      _I: makeLoader(),
      product: { _W: { _P: 'id', _I: makeLoader() } },
    },
  });

  test.each([
    { suffix: '', nested: false },
    { suffix: '/product/123', nested: false },
    { suffix: '', nested: true },
    { suffix: '/product/123', nested: true },
  ])(
    'long rest paths avoid quadratic string work: $suffix, nested=$nested',
    ({ suffix, nested }) => {
      const segmentCount = 1000;
      const routes = makeRoutes();
      if (nested) {
        const restRoute = routes._A as RouteData;
        restRoute._A = { _P: 'inner', product: restRoute.product };
        delete restRoute.product;
      }
      const pathname = '/' + Array(segmentCount).fill('a%2Fb').join('/') + suffix;
      const originalJoin = Array.prototype.join;
      let joinedSegments = 0;
      const joinSpy = vi.spyOn(Array.prototype, 'join').mockImplementation(function (
        this: unknown[],
        separator
      ) {
        joinedSegments += this.length;
        return originalJoin.call(this, separator);
      });
      let result: ReturnType<typeof matchRouteTree>;
      try {
        result = matchRouteTree(routes, pathname);
      } finally {
        joinSpy.mockRestore();
      }
      assert.isBelow(joinedSegments, segmentCount * 10);
      assert.isFalse(result.notFound);
      assert.equal(result.params.path, Array(segmentCount).fill('a/b').join('/'));
      assert.equal(result.params.id, suffix ? '123' : undefined);
      if (nested && suffix) {
        assert.equal(result.params.inner, '');
        assert.deepEqual(result.routeParts, ['[...path]', '[...inner]', 'product', '[id]']);
      }
    }
  );

  test('the segments after the rest match the route below it', async () => {
    const result = await loadRoute(makeRoutes(), false, '/sports/balls/product/123');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { path: 'sports/balls', id: '123' });
    assert.equal(result.$routeName$, '/[...path]/product/[id]');
  });

  test('the rest can be empty', async () => {
    const result = await loadRoute(makeRoutes(), false, '/product/123');
    assert.isFalse(result.$notFound$);
    assert.deepEqual(result.$params$, { path: '', id: '123' });
    assert.equal(result.$routeName$, '/[...path]/product/[id]');
  });

  test('the rest takes the longest span that still leaves a match', async () => {
    const result = await loadRoute(makeRoutes(), false, '/a/product/1/product/2');
    assert.deepEqual(result.$params$, { path: 'a/product/1', id: '2' });
  });

  test('paths that do not fit the route below fall back to the rest page', async () => {
    const routes = makeRoutes();
    for (const [pathname, path] of [
      ['/sports/balls', 'sports/balls'],
      ['/sports/product', 'sports/product'],
      ['/sports/product/1/extra', 'sports/product/1/extra'],
      ['/', ''],
    ]) {
      const result = await loadRoute(routes, false, pathname);
      assert.isFalse(result.$notFound$, pathname);
      assert.deepEqual(result.$params$, { path }, pathname);
      assert.equal(result.$routeName$, '/[...path]', pathname);
    }
  });

  test('a static route still outranks the rest', async () => {
    const routes = makeRoutes();
    routes.about = { _I: makeLoader() };
    const result = await loadRoute(routes, false, '/about');
    assert.deepEqual(result.$params$, {});
    assert.equal(result.$routeName$, '/about');
  });

  test('segments below the rest without a page do not match', async () => {
    const routes: RouteData = {
      _A: { _P: 'path', product: { _W: { _P: 'id', _L: makeLoader() } } },
    };
    const result = await loadRoute(routes, false, '/a/product/1');
    assert.isTrue(result.$notFound$);
  });

  test('layouts and loaders along the way get the paths they were matched at', async () => {
    const routes: RouteData = {
      _A: {
        _P: 'path',
        _L: makeLoader(),
        _R: ['rest-layout-loader'],
        _I: makeLoader(),
        product: { _W: { _P: 'id', _I: makeLoader(), _D: ['product-loader'] } },
      },
    };
    for (const [pathname, restPath] of [
      ['/sports/balls/product/7/', '/sports/balls/'],
      ['/product/7/', '/'],
    ]) {
      const result = await loadRoute(routes, false, pathname);
      assert.isFalse(result.$notFound$, pathname);
      // the rest layout and the product page
      assert.equal(result.$mods$.length, 2, pathname);
      assert.deepEqual(
        result.$loaderPaths$,
        { 'rest-layout-loader': restPath, 'product-loader': pathname },
        pathname
      );
    }
  });
});

test('loadRoute — underscore-prefixed static segments use escaped trie keys', async () => {
  const routes: RouteData = {
    _4: makeLoader(),
    __drafts: { _I: makeLoader() },
    _W: { _P: 'slug', _I: makeLoader() },
  };

  const drafts = await loadRoute(routes, false, '/_drafts');
  assert.isFalse(drafts.$notFound$);
  assert.equal(drafts.$routeName$, '/_drafts');

  // `_4` is the 404 boundary, not a static route.
  const metadataName = await loadRoute(routes, false, '/_4');
  assert.isFalse(metadataName.$notFound$);
  assert.deepEqual(metadataName.$params$, { slug: '_4' });
});

test('loadRoute — rewrite targets through escaped keys resolve the unescaped path', async () => {
  const routes: RouteData = {
    __drafts: { _I: makeLoader(), _R: ['draftsLoader'] },
    entwuerfe: { _G: '/__drafts' },
  };

  const result = await loadRoute(routes, false, '/entwuerfe');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { draftsLoader: '/_drafts/' });
});

test('loadRoute — rewrite targets keep the original static segment casing for loader paths', async () => {
  const routes: RouteData = {
    api: {
      anyschema: { _C: 'AnySchema', _I: makeLoader(), _R: ['layoutLoader'] },
    },
    source: { _G: '/api/anyschema/' },
  };

  const result = await loadRoute(routes, false, '/source/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { layoutLoader: '/api/AnySchema/' });
});

test('loadRoute — rewrite targets keep the original casing of underscore-prefixed static segments', async () => {
  const routes: RouteData = {
    __drafts: { _C: '_Drafts', _I: makeLoader(), _R: ['draftsLoader'] },
    entwuerfe: { _G: '/__drafts' },
  };

  const result = await loadRoute(routes, false, '/entwuerfe');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { draftsLoader: '/_Drafts/' });
});

test('loadRoute — rewrite targets preserve multiple leading underscores on static segments', async () => {
  const routes: RouteData = {
    ___drafts: { _C: '__Drafts', _I: makeLoader(), _R: ['doubleDraftsLoader'] },
    entwuerfe: { _G: '/___drafts' },
  };

  const result = await loadRoute(routes, false, '/entwuerfe');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { doubleDraftsLoader: '/__Drafts/' });
});

test('loadRoute — direct navigation uses canonical static casing for loader paths', async () => {
  const routes: RouteData = {
    api: {
      anyschema: {
        _C: 'AnySchema',
        _L: makeLoader(),
        _R: ['layoutLoader'],
        _W: {
          _P: 'id',
          _I: makeLoader(),
          _D: ['pageLoader'],
        },
      },
    },
    __drafts: {
      _C: '_Drafts',
      _I: makeLoader(),
      _R: ['draftsLayout'],
      _D: ['draftsPage'],
    },
  };

  for (const pathname of ['/api/anyschema/AbC%20D', '/API/ANYSCHEMA/AbC%20D/']) {
    const dynamicResult = await loadRoute(routes, false, pathname);
    assert.isFalse(dynamicResult.$notFound$, pathname);
    assert.deepEqual(dynamicResult.$params$, { id: 'AbC D' }, pathname);
    assert.deepEqual(
      dynamicResult.$loaderPaths$,
      {
        layoutLoader: '/api/AnySchema/',
        pageLoader: '/api/AnySchema/AbC%20D/',
      },
      pathname
    );
  }

  const draftsResult = await loadRoute(routes, false, '/_drafts');
  assert.isFalse(draftsResult.$notFound$);
  assert.deepEqual(draftsResult.$loaderPaths$, {
    draftsLayout: '/_Drafts/',
    draftsPage: '/_Drafts/',
  });
});

test('loadRoute — an index inside a group uses canonical static casing for loader paths', async () => {
  const routes: RouteData = {
    foo: { _C: 'Foo', _M: [{ _I: makeLoader(), _R: ['groupLoader'] }] },
  };

  const result = await loadRoute(routes, false, '/FOO/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$loaderPaths$, { groupLoader: '/Foo/' });
});

test('loadRoute — an empty rest param uses canonical static casing for loader paths', async () => {
  const routes: RouteData = {
    docs: { _C: 'Docs', _A: { _P: 'path', _I: makeLoader(), _R: ['restLoader'] } },
  };

  const result = await loadRoute(routes, false, '/DOCS/');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$params$, { path: '' });
  assert.deepEqual(result.$loaderPaths$, { restLoader: '/Docs/' });
});

test('loadRoute — canonical static segments keep URL path characters like @ and + unencoded', async () => {
  const routes: RouteData = {
    '@user': { _I: makeLoader(), _R: ['atUser'] },
    'c++': { _I: makeLoader(), _R: ['cpp'] },
    '@admin': { _C: '@Admin', _I: makeLoader(), _R: ['atAdmin'] },
  };

  const atUser = await loadRoute(routes, false, '/@user/');
  assert.deepEqual(atUser.$loaderPaths$, { atUser: '/@user/' });

  const cpp = await loadRoute(routes, false, '/c++/');
  assert.deepEqual(cpp.$loaderPaths$, { cpp: '/c++/' });

  const atAdmin = await loadRoute(routes, false, '/@admin/');
  assert.deepEqual(atAdmin.$loaderPaths$, { atAdmin: '/@Admin/' });
});

test('loadRoute — rewrite targets keep URL path characters unencoded in loader paths', async () => {
  const routes: RouteData = {
    '@user': { _I: makeLoader(), _R: ['atUser'] },
    'c++': { _I: makeLoader(), _R: ['cpp'] },
    at: { _G: '/@user' },
    cpp: { _G: '/c++' },
    target: {
      _W: { _P: 'id', _I: makeLoader(), _R: ['targetLoader'] },
    },
    dynamic: { _W: { _P: 'id', _G: 'target/_W' } },
  };

  assert.deepEqual((await loadRoute(routes, false, '/at/')).$loaderPaths$, {
    atUser: '/@user/',
  });
  assert.deepEqual((await loadRoute(routes, false, '/cpp/')).$loaderPaths$, {
    cpp: '/c++/',
  });
  assert.deepEqual((await loadRoute(routes, false, '/dynamic/@user/')).$loaderPaths$, {
    targetLoader: '/target/@user/',
  });
  assert.deepEqual((await loadRoute(routes, false, '/dynamic/c++/')).$loaderPaths$, {
    targetLoader: '/target/c++/',
  });
});

// ─── Menu (_N) trie tests ───────────────────────────────────────────────────────

test('loadRoute — _N menu from ancestor is used for child route', async () => {
  const menuLoader: MenuModuleLoader = async () => ({ default: { text: 'Docs Menu' } });
  const pageLoader = makeLoader();
  const routes: RouteData = {
    docs: {
      _N: menuLoader,
      intro: {
        _I: pageLoader,
      },
    },
  };
  const result = await loadRoute(routes, false, '/docs/intro');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$menu$, { text: 'Docs Menu' });
});

test('loadRoute — deeper _N overrides ancestor _N', async () => {
  const rootMenu: MenuModuleLoader = async () => ({ default: { text: 'Root' } });
  const docsMenu: MenuModuleLoader = async () => ({ default: { text: 'Docs' } });
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _N: rootMenu,
    docs: {
      _N: docsMenu,
      intro: {
        _I: pageLoader,
      },
    },
  };
  const result = await loadRoute(routes, false, '/docs/intro');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$menu$, { text: 'Docs' });
});

test('loadRoute — root _N used when no deeper menu exists', async () => {
  const rootMenu: MenuModuleLoader = async () => ({ default: { text: 'Root' } });
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _N: rootMenu,
    blog: {
      _I: pageLoader,
    },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$menu$, { text: 'Root' });
});

test('loadRoute — no _N means no menu', async () => {
  const pageLoader = makeLoader();
  const routes: RouteData = {
    blog: {
      _I: pageLoader,
    },
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.isUndefined(result.$menu$);
});

test('loadRoute — _N in _M group is picked up', async () => {
  const menuLoader: MenuModuleLoader = async () => ({ default: { text: 'Group Menu' } });
  const pageLoader = makeLoader();
  const routes: RouteData = {
    _M: [
      {
        _N: menuLoader,
        blog: {
          _I: pageLoader,
        },
      },
    ],
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isFalse(result.$notFound$);
  assert.deepEqual(result.$menu$, { text: 'Group Menu' });
});

// ─── Empty node tests ─────────────────────────────────────────────────────────

test('loadRoute — empty object leaf node is a 404 (no false match)', async () => {
  // Simulates a trie with a directory that has no route files — the serializer
  // should prune these, but if one slips through, the runtime must not treat it
  // as a valid match.
  const routes: RouteData = {
    blog: {}, // empty leaf — no _I, no _L, nothing
  };
  const result = await loadRoute(routes, false, '/blog');
  assert.isTrue(result.$notFound$);
});

test('loadRoute — empty intermediate node still finds deeper routes', async () => {
  const pageLoader = makeLoader();
  const routes: RouteData = {
    docs: {
      // no _I or _L here — just a passthrough directory
      guide: {
        _I: pageLoader,
      },
    },
  };
  const result = await loadRoute(routes, false, '/docs/guide');
  assert.isFalse(result.$notFound$);
  assert.equal(result.$mods$.length, 1);
});

test('loadRoute — empty _M group is ignored', async () => {
  const routes: RouteData = {
    _M: [{}], // empty group — no routes, no layouts
  };
  const result = await loadRoute(routes, false, '/anything');
  assert.isTrue(result.$notFound$);
});

test('loadRoute — layout overrides exclude inherited loader metadata', async () => {
  const routes: RouteData = {
    _L: makeLoader(),
    _R: ['default-layout', 'plugin'],
    isolated: { _I: [makeLoader()], _D: ['plugin', 'page'] },
    named: { _I: [makeLoader(), makeLoader()], _D: ['plugin', 'named-layout', 'page'] },
  };
  const isolated = await loadRoute(routes, false, '/isolated/');
  assert.deepEqual(isolated.$loaders$, ['plugin', 'page']);
  assert.deepEqual(isolated.$loaderPaths$, { plugin: '/', page: '/isolated/' });
  assert.deepEqual(isolated.$loaderParams$, { plugin: {}, page: {} });
  const named = await loadRoute(routes, false, '/named/');
  assert.deepEqual(named.$loaders$, ['plugin', 'named-layout', 'page']);
  assert.deepEqual(named.$loaderPaths$, {
    plugin: '/',
    'named-layout': '/named/',
    page: '/named/',
  });
});

test('loadRoute — rewrites use target loader metadata and layout overrides', async () => {
  const routes: RouteData = {
    _L: makeLoader(),
    _R: ['root'],
    target: { _I: [makeLoader()], _D: ['page'] },
    source: { _L: makeLoader(), _R: ['source'], alias: { _G: 'target' } },
  };
  const result = await loadRoute(routes, false, '/source/alias/');
  assert.deepEqual(result.$loaders$, ['page']);
  assert.deepEqual(result.$loaderPaths$, { page: '/source/alias/' });
});

test('loadRoute — chained rewrites keep target layout paths and dynamic params', async () => {
  const routes: RouteData = {
    _R: ['plugin'],
    target: {
      _M: [
        {
          _L: makeLoader(),
          _R: ['group'],
          _W: {
            _P: 'id',
            _L: makeLoader(),
            _R: ['layout'],
            _I: makeLoader(),
            _D: ['page'],
          },
        },
      ],
    },
    intermediate: { _W: { _P: 'id', _G: 'target/_W' } },
    source: { _R: ['source'], _W: { _P: 'id', _G: 'intermediate/_W' } },
  };
  const result = await loadRoute(routes, false, '/source/42/');
  assert.deepEqual(result.$loaders$, ['plugin', 'group', 'layout', 'page']);
  assert.deepEqual(result.$loaderPaths$, {
    plugin: '/',
    group: '/target/',
    layout: '/target/42/',
    page: '/source/42/',
  });
  assert.deepEqual(result.$loaderParams$, {
    plugin: {},
    group: {},
    layout: { id: '42' },
    page: { id: '42' },
  });
  assert.deepEqual(result.$params$, { id: '42' });
});

const makeLayout = (key: string): ModuleLoader => Object.assign(makeLoader(), { _K: key });

describe('getLayoutKeys', () => {
  test('returns the layout keys of a matched route, outermost first', () => {
    const routes: RouteData = {
      _L: makeLayout('Layout'),
      docs: { _L: makeLayout('DocsLayout'), intro: { _I: makeLoader() } },
    };

    const { loaders } = matchRouteTree(routes, '/docs/intro/');

    assert.deepEqual(getLayoutKeys(loaders), ['Layout', 'DocsLayout']);
  });

  test('includes the layouts of pathless groups', () => {
    const routes: RouteData = {
      _L: makeLayout('Layout'),
      _M: [{ _L: makeLayout('AppLayout'), about: { _I: makeLoader() } }],
    };

    const { loaders } = matchRouteTree(routes, '/about/');

    assert.deepEqual(getLayoutKeys(loaders), ['Layout', 'AppLayout']);
  });
});

describe('getNewLayoutKeys', () => {
  test('same layouts: none', () => {
    assert.deepEqual(getNewLayoutKeys(['Layout', 'Docs'], ['Layout', 'Docs']), []);
  });

  test('one more layout on the destination: that layout', () => {
    assert.deepEqual(getNewLayoutKeys(['Layout'], ['Layout', 'Docs']), ['Docs']);
  });

  test('a different layout at the same depth: it and every deeper one', () => {
    assert.deepEqual(
      getNewLayoutKeys(['Layout', 'Blog', 'Sidebar'], ['Layout', 'Docs', 'Sidebar']),
      ['Docs', 'Sidebar']
    );
  });

  test('fewer layouts on the destination: none', () => {
    assert.deepEqual(getNewLayoutKeys(['Layout', 'Docs'], ['Layout']), []);
  });

  test('current route unknown: every layout of the destination', () => {
    assert.deepEqual(getNewLayoutKeys(undefined, ['Layout', 'Docs']), ['Layout', 'Docs']);
  });
});
