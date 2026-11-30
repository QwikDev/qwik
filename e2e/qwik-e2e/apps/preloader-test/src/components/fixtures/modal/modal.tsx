import { component$, isServer, Slot, useSignal, useTask$, type Signal } from '@qwik.dev/core';

export const Modal = component$<{ open: Signal<boolean> }>(({ open }) => {
  const dialog = useSignal<HTMLDialogElement>();

  useTask$(() => {
    const isOpen = open.value;
    if (isServer) {
      return;
    }
    if (isOpen) {
      dialog.value?.showModal();
    } else {
      dialog.value?.close();
    }
  });

  return (
    <dialog ref={dialog} class="modal" onClose$={() => (open.value = false)}>
      {open.value && <Slot />}
      <button onClick$={() => (open.value = false)}>Close</button>
    </dialog>
  );
});
