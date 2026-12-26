import type { OutOfOrderRevealBoundary } from '../control-flow/pending-utils';
import { QPendingResolved } from '../shared/utils/markers';
import type { SSRContainer, SSROutOfOrderSegment } from './ssr-types';

const Q_CONTAINER_SELECTOR = '[q\\:container]:not([q\\:container=html]):not([q\\:container=text])';

/**
 * Older out-of-order executors require a placeholder in the result parent. A Catch fallback is the
 * only segment that can arrive without one, so create it immediately before qO() handles the
 * segment. This keeps the no-error path free of unused placeholders while remaining compatible with
 * a cached executor from before the Catch fallback change.
 */
const emitLegacyPlaceholder = (ssr: SSRContainer, boundaryId: number): void => {
  const id = String(boundaryId);
  const containerSelector = JSON.stringify(Q_CONTAINER_SELECTOR);
  const hostSelector = JSON.stringify(`[q\\:rp="${id}"][q\\:cf]`);
  const placeholderSelector = JSON.stringify(`template[q\\:r="${id}"]`);
  ssr.emitInlineScript(
    `(()=>{const q=${containerSelector},c=document.currentScript?.closest(q)||null,` +
      `h=${hostSelector},p=${placeholderSelector},owns=e=>e.closest(q)===c;` +
      `const host=c?.matches(h)?c:Array.from((c||document).querySelectorAll(h)).find(owns);` +
      `if(host&&!Array.from(host.querySelectorAll(p)).some(owns)){` +
      `const t=document.createElement('template');t.setAttribute('q:r','${id}');host.appendChild(t)}})()`
  );
};

/** Finalizes a deferred segment and emits its swap scripts; shared by Pending and Catch. */
export async function finalizeAndSwapOutOfOrderSegment(
  ssr: SSRContainer,
  boundaryId: number,
  rendered: SSROutOfOrderSegment,
  revealBoundary: OutOfOrderRevealBoundary | null,
  ensureLegacyPlaceholder = false
): Promise<void> {
  const segmentId = String(boundaryId);
  const result = await rendered.container.$finalizeOutOfOrderSegment$(segmentId, rendered);
  // The shell may have entered an svg while the segment was finalizing.
  ssr.$emitWhenScriptSafe$(() => {
    ssr.write(`<template ${QPendingResolved}="${boundaryId}"${revealBoundary?.attrs ?? ''}>`);
    ssr.write(result.html);
    ssr.write('</template>');
    ssr.emitOutOfOrderSegmentScripts(result.scripts);
    ssr.emitOutOfOrderExecutorIfNeeded();
    if (ensureLegacyPlaceholder) {
      emitLegacyPlaceholder(ssr, boundaryId);
    }
    ssr.emitInlineScript(`qO(${boundaryId})`);
    const errorSwapIds = rendered.container.$errorSwapIds$;
    if (__EXPERIMENTAL__.catchBoundary && errorSwapIds?.length) {
      ssr.emitErrorSwapExecutorIfNeeded();
      for (let i = 0; i < errorSwapIds.length; i++) {
        ssr.emitInlineScript(`qErr(${errorSwapIds[i]})`);
      }
    }
  });
  // qO() is the browser-visible handoff for this segment, so flush it immediately.
  await ssr.streamHandler.flush();
}
