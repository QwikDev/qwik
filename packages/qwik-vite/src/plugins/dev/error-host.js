if (typeof HTMLElement !== 'undefined') {
  const openedOverlays = new Set();

  const toText = (read, fallback) => {
    try {
      return String(read());
    } catch {
      return fallback;
    }
  };

  const toOverlayError = (error) => {
    const isError = error instanceof Error;
    return {
      message: toText(
        () => (isError ? error.message : error),
        'A value that cannot be shown as text was thrown'
      ),
      stack: isError ? toText(() => error.stack ?? '', '') : '',
    };
  };

  const closeOverlays = (overlays) => overlays.forEach((overlay) => overlay.close());

  const showError = (error) => {
    const ErrorOverlay = customElements.get('vite-error-overlay');
    if (!ErrorOverlay) {
      return;
    }
    const overlay = new ErrorOverlay(toOverlayError(error));
    closeOverlays(document.querySelectorAll('vite-error-overlay'));
    openedOverlays.clear();
    document.body.appendChild(overlay);
    openedOverlays.add(overlay);
  };

  const viteClient = document.querySelector('script[src$="/@vite/client"]');
  if (viteClient) {
    import(viteClient.src)
      .then(({ createHotContext }) => {
        createHotContext('/@qwik-error-overlay').on('vite:beforeUpdate', () => {
          closeOverlays(openedOverlays);
          openedOverlays.clear();
        });
      })
      .catch(() => {});
  }

  document.addEventListener('qdeverror', (ev) => showError(ev.detail.error));
  document.addEventListener('qerror', (ev) => showError(ev.detail.error));
}
