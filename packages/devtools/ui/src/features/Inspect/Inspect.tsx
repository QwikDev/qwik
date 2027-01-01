import { component$, useSignal, useVisibleTask$ } from '@qwik.dev/core';
import { getDevtoolsRpc } from '../../devtools/rpc';
import { setupIframeThemeSync } from './iframe-theme';

export const Inspect = component$(() => {
  const inspectSrc = useSignal<string | null>();
  const iframeRef = useSignal<HTMLIFrameElement>();

  useVisibleTask$(async ({ cleanup }) => {
    let active = true;
    cleanup(() => {
      active = false;
    });
    let src: string | null = null;
    try {
      const rpc = await getDevtoolsRpc();
      const path = await rpc.getInspectPath?.();
      if (path?.startsWith('/')) {
        const url = new URL(path, location.origin);
        if (url.origin === location.origin && url.pathname.endsWith('/.vite-inspect/')) {
          src = url.href;
        }
      }
    } catch {
      // An older server does not report Inspect availability.
    }
    if (active) {
      inspectSrc.value = src;
    }
  });

  useVisibleTask$(({ track, cleanup }) => {
    const iframe = track(() => iframeRef.value);
    if (!iframe) {
      return;
    }
    let stopThemeSync: (() => void) | undefined;
    const syncTheme = () => {
      stopThemeSync?.();
      stopThemeSync = setupIframeThemeSync(iframe);
    };
    iframe.addEventListener('load', syncTheme);
    syncTheme();
    cleanup(() => {
      iframe.removeEventListener('load', syncTheme);
      stopThemeSync?.();
    });
  });

  return (
    <div class="border-glass-border bg-card-item-bg h-full w-full flex-1 overflow-hidden rounded-2xl border">
      {inspectSrc.value ? (
        <iframe
          ref={iframeRef}
          src={inspectSrc.value}
          title="Vite Inspect"
          id="inspect_qwik"
          class="h-full w-full rounded-xl"
        />
      ) : (
        <div class="text-muted-foreground flex h-full flex-col items-center justify-center-safe gap-2 overflow-y-auto p-4 text-center text-sm">
          {inspectSrc.value === undefined ? (
            <p role="status">Checking Vite DevTools…</p>
          ) : (
            <>
              <p>Inspect requires Vite DevTools.</p>
              <p>
                Install <code>@vitejs/devtools</code>, enable <code>devtools: true</code> in your
                Vite config, and restart Vite.
              </p>
              <a href="https://devtools.vite.dev/guide/" target="_blank" rel="noreferrer">
                Vite DevTools setup guide
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
});
