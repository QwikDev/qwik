import { parsePageWindowMessage, type ExtensionMessage } from '@qwik.dev/devtools/kit';

type PageMessageEvent = Pick<MessageEvent, 'source' | 'origin' | 'data'>;

/**
 * Turns a `window` message into a panel message, or null. Source and origin only prove the message
 * came from the page's own window, so the shape is checked and element picks need a trusted press.
 */
export function acceptPageMessage(
  event: PageMessageEvent,
  pageWindow: Window,
  pendingPick: { qId?: string; colonId?: string } | null
): ExtensionMessage | null {
  if (event.source !== pageWindow || event.origin !== pageWindow.location.origin) {
    return null;
  }

  const message = parsePageWindowMessage(event.data);
  if (!message) {
    return null;
  }

  switch (message.type) {
    case 'COMPONENT_TREE_UPDATE':
      return { type: message.type, payload: message.tree };
    case 'RENDER_EVENT':
      return { type: message.type, payload: message.event };
    case '__QWIK_DT_ELEMENT_PICKED':
      return pendingPick
        ? {
            type: 'ELEMENT_PICKED',
            payload: { ...pendingPick, treeNodeId: message.treeNodeId ?? undefined },
          }
        : null;
  }
}
