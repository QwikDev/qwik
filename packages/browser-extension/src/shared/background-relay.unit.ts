import { beforeEach, describe, expect, test, vi } from 'vitest';

type Listener = (...args: any[]) => any;

const fake = vi.hoisted(() => {
  const listeners = { onConnect: [] as Listener[], onMessage: [] as Listener[] };
  const browser = {
    runtime: {
      id: 'self-id',
      onConnect: { addListener: (fn: Listener) => listeners.onConnect.push(fn) },
      onMessage: { addListener: (fn: Listener) => listeners.onMessage.push(fn) },
    },
    tabs: {
      sendMessage: vi.fn(async () => ({ type: 'OK' })),
      onUpdated: { addListener: vi.fn() },
    },
  };
  return { listeners, browser };
});

vi.mock('wxt/browser', () => ({ browser: fake.browser }));
vi.mock('wxt/utils/define-background', () => ({
  defineBackground: (main: () => void) => ({ main }),
}));

import background from '../entrypoints/background';

function connectPanel(tabId = 7, senderId = 'self-id') {
  const portMessages: Listener[] = [];
  const port = {
    name: `devtools-${tabId}`,
    sender: { id: senderId },
    postMessage: vi.fn(),
    onDisconnect: { addListener: vi.fn() },
    onMessage: { addListener: (fn: Listener) => portMessages.push(fn) },
  };
  fake.listeners.onConnect.forEach((fn) => fn(port));
  return { port, send: (msg: unknown) => portMessages.forEach((fn) => fn(msg)) };
}

describe('background relay', () => {
  beforeEach(() => {
    fake.listeners.onConnect.length = 0;
    fake.listeners.onMessage.length = 0;
    fake.browser.tabs.sendMessage.mockClear();
    (background as unknown as { main: () => void }).main();
  });

  test('relays a valid panel request to the tab: START_INSPECT reaches tab 7', () => {
    const { send } = connectPanel(7);

    send({ type: 'START_INSPECT' });

    expect(fake.browser.tabs.sendMessage).toHaveBeenCalledWith(7, { type: 'START_INSPECT' });
  });

  test('checks tab replies before forwarding them to the panel', async () => {
    const { port, send } = connectPanel();
    fake.browser.tabs.sendMessage.mockResolvedValueOnce({ type: 'QWIK_DETECTION_RESULT' });
    send({ type: 'DETECT_QWIK' });
    await Promise.resolve();
    expect(port.postMessage).not.toHaveBeenCalled();
    send({ type: 'START_INSPECT' });
    await Promise.resolve();
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'OK' });
  });

  test('drops malformed panel requests: { type: "RENDER_EVENT" } without payload is not sent', () => {
    const { send } = connectPanel(7);

    send({ type: 'RENDER_EVENT' });

    expect(fake.browser.tabs.sendMessage).not.toHaveBeenCalled();
  });

  test('refuses a panel port from another extension: sender.id "other" gets no relay', () => {
    const { send } = connectPanel(7, 'other');

    send({ type: 'START_INSPECT' });

    expect(fake.browser.tabs.sendMessage).not.toHaveBeenCalled();
  });

  test('drops malformed messages from the content script: a render event without payload is not relayed', () => {
    const { port } = connectPanel(7);

    fake.listeners.onMessage.forEach((fn) =>
      fn({ type: 'RENDER_EVENT' }, { id: 'self-id', tab: { id: 7 } })
    );

    expect(port.postMessage).not.toHaveBeenCalled();
  });

  test('drops messages from another extension: sender.id "other" is not relayed', () => {
    const { port } = connectPanel(7);

    fake.listeners.onMessage.forEach((fn) =>
      fn({ type: 'PAGE_CHANGED' }, { id: 'other', tab: { id: 7 } })
    );

    expect(port.postMessage).not.toHaveBeenCalled();
  });

  test('relays a valid content script message to its panel: PAGE_CHANGED from tab 7 reaches the port', () => {
    const { port } = connectPanel(7);

    fake.listeners.onMessage.forEach((fn) =>
      fn({ type: 'PAGE_CHANGED' }, { id: 'self-id', tab: { id: 7 } })
    );

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'PAGE_CHANGED' });
  });
});
