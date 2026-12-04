import type { Sim } from "./sim";

/** Non-reactive handles shared between the render loop and the DOM overlay. */
export const bridge: {
  sim: Sim | null;
  /** pointer in CSS pixels, or null when off the canvas */
  pointer: { x: number; y: number } | null;
  pointerDirty: boolean;
  dragging: boolean;
  labels: HTMLDivElement | null;
  tooltip: HTMLDivElement | null;
  reticle: HTMLDivElement | null;
  lastInput: number;
} = {
  sim: null,
  pointer: null,
  pointerDirty: false,
  dragging: false,
  labels: null,
  tooltip: null,
  reticle: null,
  lastInput: 0,
};
