import { MediaQuery } from "svelte/reactivity";

// Offer equivalents for shortcuts whenever fingers are available, including on a
// hybrid device. The individual pointer event still decides how a control behaves.
export const touchAvailable = new MediaQuery("(any-pointer: coarse)");
export const rotateToPlay = new MediaQuery("(pointer: coarse) and (orientation: portrait) and (max-width: 820px)");
