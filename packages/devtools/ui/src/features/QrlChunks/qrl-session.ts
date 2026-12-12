import {
  DEVTOOLS_MESSAGES,
  type DevQrlSnapshot,
  type ViteClientContext,
} from '@qwik.dev/devtools/kit';

export function watchQrlSegments(
  hot: ViteClientContext,
  read: () => Promise<DevQrlSnapshot | null>,
  update: (data: DevQrlSnapshot | null | undefined) => void
) {
  let request = 0;
  let revision = -1;
  const disconnected = () => {
    request++;
    revision = -1;
    update(undefined);
  };
  const refresh = async () => {
    const current = ++request;
    try {
      const next = await read();
      if (current === request && (!next || next.revision > revision)) {
        revision = next?.revision ?? -1;
        update(next);
      }
    } catch {
      if (current === request) {
        disconnected();
      }
    }
  };
  const event = DEVTOOLS_MESSAGES.events.qrlSegments;
  // Vite queues RPC replies behind the current event.
  const onChange = () => {
    void refresh();
  };
  hot.on(event, onChange);
  hot.on('vite:ws:connect', onChange);
  hot.on('vite:ws:disconnect', disconnected);
  onChange();
  return () => {
    request++;
    hot.off?.(event, onChange);
    hot.off?.('vite:ws:connect', onChange);
    hot.off?.('vite:ws:disconnect', disconnected);
  };
}
