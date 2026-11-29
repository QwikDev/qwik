if (typeof HTMLElement !== 'undefined') {
  const toError = (error) => {
    if (error instanceof Error) {
      return error;
    }
    try {
      return new Error(String(error));
    } catch {
      return new Error('A value that cannot be shown as text was thrown');
    }
  };

  const showError = (error) => {
    const ErrorOverlay = customElements.get('vite-error-overlay');
    if (!ErrorOverlay) {
      return;
    }
    const shownError = toError(error);
    document.querySelectorAll('vite-error-overlay').forEach((overlay) => overlay.close());
    document.body.appendChild(new ErrorOverlay(shownError));
  };

  document.addEventListener('qdeverror', (ev) => showError(ev.detail.error));
  document.addEventListener('qerror', (ev) => showError(ev.detail.error));
}
