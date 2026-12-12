import type { Signal } from '@qwik.dev/core';

export const ZOOM = { min: 40, max: 220, initial: 100, step: 20 };

export function zoomAt(view: HTMLElement, zoom: Signal<number>, delta: number, event?: WheelEvent) {
  const next = Math.max(ZOOM.min, Math.min(ZOOM.max, zoom.value + delta));
  if (next === zoom.value) {
    return;
  }
  let x = view.clientWidth / 2;
  let y = view.clientHeight / 2;
  if (event) {
    const rect = view.getBoundingClientRect();
    x = event.clientX - rect.left;
    y = event.clientY - rect.top;
  }
  const ratio = next / zoom.value;
  const left = (view.scrollLeft + x) * ratio - x;
  const top = (view.scrollTop + y) * ratio - y;
  zoom.value = next;
  view.style.setProperty('--zoom', String(next / 100));
  view.scrollLeft = left;
  view.scrollTop = top;
}

export function enableNavigation(view: HTMLElement, zoom: Signal<number>) {
  const events = new AbortController();
  const signal = events.signal;
  view.addEventListener(
    'wheel',
    (event) => {
      if (!event.deltaY || !(event.ctrlKey || event.metaKey)) {
        return;
      }
      event.preventDefault();
      zoomAt(view, zoom, (-Math.sign(event.deltaY) * ZOOM.step) / 2, event);
    },
    { passive: false, signal }
  );

  let startX = 0;
  let startY = 0;
  view.addEventListener(
    'pointerdown',
    (event) => {
      if (
        event.button !== 0 ||
        event.pointerType === 'touch' ||
        (event.target as Element).closest('button')
      ) {
        return;
      }
      startX = event.clientX + view.scrollLeft;
      startY = event.clientY + view.scrollTop;
      view.setPointerCapture(event.pointerId);
    },
    { signal }
  );
  view.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'touch' && view.hasPointerCapture(event.pointerId)) {
        view.scrollTo(startX - event.clientX, startY - event.clientY);
      }
    },
    { signal }
  );

  return () => events.abort();
}
