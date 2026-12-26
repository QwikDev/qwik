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
  const resultParentSelector = JSON.stringify('[q\\:rp]');
  const placeholderSelector = JSON.stringify(`template[q\\:r="${id}"]`);
  ssr.emitInlineScript(
    `(()=>{const s=document.currentScript,c=s?.closest(${containerSelector})||document,own=c.nodeType===1&&c.matches(${resultParentSelector})?c:null,hosts=c.querySelectorAll(${resultParentSelector});for(let i=-1;i<hosts.length;i++){const h=i<0?own:hosts[i];if(h&&h.getAttribute('q:rp')==='${id}'&&h.hasAttribute('q:cf')){if(!h.querySelector(${placeholderSelector})){const t=document.createElement('template');t.setAttribute('q:r','${id}');h.appendChild(t)}break}}})()`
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
