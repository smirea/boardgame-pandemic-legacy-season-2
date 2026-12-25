const stop = (event: Event) => event.stopPropagation();

/**
 * Keeps a press on a control over the board from the camera. Svelte handles `onpointerdown` at the document, after
 * the camera controls have already captured the pointer, so this stops the event natively.
 */
export const keepFromCamera = (node: HTMLElement) => {
  node.addEventListener("pointerdown", stop);
  return () => node.removeEventListener("pointerdown", stop);
};
