import { expect, test } from 'vitest';
import { createMcpServer } from './server';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';

test('advertises read-only tools and workflow instructions', async () => {
  const server = createMcpServer(async (name, args) => {
    if (name === 'inspect_page') {
      throw new Error('Open a Qwik page in your browser.');
    }
    return { routerInstalled: false, routes: [] };
  });
  const client = new Client({ name: 'test', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    expect(client.getInstructions()).toContain('search_docs');
    expect(client.getInstructions()).toContain('search_api');
    expect(client.getInstructions()).toContain(
      'Before porting Qwik v1 code, read the upgrade guide with get_doc id "/docs/upgrade/"'
    );
    expect(client.getInstructions()).toContain('inspect_page');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'get_project_info',
      'list_routes',
      'get_dev_errors',
      'inspect_page',
      'locate_element',
      'search_docs',
      'get_doc',
      'get_best_practices',
      'search_api',
      'get_api',
    ]);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint && tool.outputSchema)).toBe(true);
    // list_routes picks a dev server by devUrl; page tools find theirs by page.
    const inputs = Object.fromEntries(
      tools.map((tool) => [tool.name, tool.inputSchema.properties])
    );
    expect(inputs.list_routes).toHaveProperty('devUrl');
    for (const name of ['get_dev_errors', 'inspect_page', 'locate_element']) {
      expect(inputs[name]).not.toHaveProperty('devUrl');
    }
    for (const name of ['search_api', 'get_api']) {
      expect(tools.find((tool) => tool.name === name)?.description).toContain(
        'a type the reports leave out'
      );
    }
    expect(
      (await client.callTool({ name: 'list_routes', arguments: {} })).structuredContent
    ).toEqual({ routerInstalled: false, routes: [] });
    expect(await client.callTool({ name: 'inspect_page', arguments: {} })).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'Open a Qwik page in your browser.' }],
    });
    expect(
      await client.callTool({ name: 'inspect_page', arguments: { includeHtml: 'yes' } })
    ).toMatchObject({ isError: true });
  } finally {
    await client.close();
    await server.close();
  }
});
