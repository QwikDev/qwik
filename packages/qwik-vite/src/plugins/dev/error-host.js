if (typeof HTMLElement !== 'undefined') {
  const showError = (error) => {
    const ErrorOverlay = customElements.get('vite-error-overlay');
    if (!ErrorOverlay) {
      return;
    }
    document.querySelectorAll('vite-error-overlay').forEach((overlay) => overlay.close());
    const shownError = error instanceof Error ? error : new Error(String(error));
    document.body.appendChild(new ErrorOverlay(shownError));
  };

  document.addEventListener('qdeverror', (ev) => showError(ev.detail.error));
  document.addEventListener('qerror', (ev) => showError(ev.detail.error));
}
