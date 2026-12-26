import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { parseExtensionMessage } from '@qwik.dev/devtools/kit';

export default defineBackground(() => {
  const devtoolsPorts = new Map<number, chrome.runtime.Port>();

  browser.runtime.onConnect.addListener((port) => {
    if (port.sender?.id !== browser.runtime.id || !port.name.startsWith('devtools-')) {
      return;
    }

    const segments = port.name.split('-');
    if (segments.length < 2) {
      return;
    }
    const tabId = parseInt(segments[1], 10);
    if (Number.isNaN(tabId)) {
      return;
    }

    devtoolsPorts.set(tabId, port);

    port.onDisconnect.addListener(() => {
      devtoolsPorts.delete(tabId);
    });

    port.onMessage.addListener((raw: unknown) => {
      const msg = parseExtensionMessage(raw);
      if (!msg) {
        return;
      }

      browser.tabs
        .sendMessage(tabId, msg)
        .then((raw: unknown) => {
          const response = parseExtensionMessage(raw);
          if (!response) {
            return;
          }
          try {
            port.postMessage(response);
          } catch (err) {
            console.warn('[Qwik DevTools] background relay error:', err);
          }
        })
        .catch((err: unknown) => {
          try {
            port.postMessage({
              type: `${msg.type}_ERROR`,
              payload: { error: String(err) },
            });
          } catch {
            // port disconnected, nothing to do
          }
        });
    });
  });

  // Forward content-script-initiated messages to the corresponding panel
  browser.runtime.onMessage.addListener((raw: unknown, sender) => {
    const msg = sender.id === browser.runtime.id ? parseExtensionMessage(raw) : null;
    if (!msg) {
      return;
    }
    const tabId = sender.tab?.id;
    if (tabId !== undefined && devtoolsPorts.has(tabId)) {
      try {
        devtoolsPorts.get(tabId)?.postMessage(msg);
      } catch {
        // port disconnected
      }
    }
  });

  // Notify panel on full-page navigations (non-SPA)
  browser.tabs.onUpdated.addListener((tabId: number, changeInfo: { status?: string }) => {
    if (changeInfo.status === 'complete' && devtoolsPorts.has(tabId)) {
      try {
        devtoolsPorts.get(tabId)?.postMessage({ type: 'PAGE_CHANGED' });
      } catch {
        // port disconnected
      }
    }
  });
});
