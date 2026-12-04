import type { Lens } from "./types";

type Stop = [t: number, hex: string];

/**
 * Colour lives here and nowhere else. `understanding` is a blackbody cooling curve: lightness
 * climbs to the lit range, then the hue turns cold, so dark, fading and lit separate in greyscale.
 */
export const RAMPS: Record<Lens, Stop[]> = {
  understanding: [
    [0, "#2a1712"],
    [0.1, "#5a2413"],
    [0.22, "#a63d16"],
    [0.38, "#ea7a2e"],
    [0.5, "#ffb868"],
    [0.64, "#ffd9a8"],
    [0.8, "#f1e8e2"],
    [1, "#c9dcff"],
  ],
  authorship: [
    [0, "#d8d5ce"],
    [1, "#f4f1ea"],
  ],
  provenance: [
    [0, "#b9822f"],
    [0.5, "#85827f"],
    [1, "#4a86d8"],
  ],
  churn: [
    [0, "#16302d"],
    [0.5, "#2b8678"],
    [1, "#b4f3df"],
  ],
};

export const LENS_ORDER: Lens[] = ["understanding", "authorship", "provenance", "churn"];

const parse = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

function sample(stops: Stop[], t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [t0, a] = stops[i - 1];
      const [t1, b] = stops[i];
      const k = (x - t0) / (t1 - t0 || 1);
      const A = parse(a);
      const B = parse(b);
      return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k];
    }
  }
  return parse(stops[stops.length - 1][1]);
}

export const rampRGB = (lens: Lens, t: number) => sample(RAMPS[lens], t);

export function rampCss(lens: Lens, t: number): string {
  const [r, g, b] = rampRGB(lens, t);
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
}

export function rampGradient(lens: Lens): string {
  return `linear-gradient(90deg, ${RAMPS[lens].map(([t, c]) => `${c} ${t * 100}%`).join(", ")})`;
}

/** Additive light washes toward white, so the galaxy's copy of the curve runs colder at the lit end. */
const GL_UNDERSTANDING: Stop[] = [...RAMPS.understanding.slice(0, 6), [0.8, "#e2e3f2"], [1, "#9bbcff"]];

/** Four rows of 256 texels, one per lens, RGBA8 sRGB. */
export function rampTextureData(): Uint8Array {
  const out = new Uint8Array(256 * 4 * 4);
  LENS_ORDER.forEach((lens, row) => {
    for (let x = 0; x < 256; x++) {
      const [r, g, b] = sample(lens === "understanding" ? GL_UNDERSTANDING : RAMPS[lens], x / 255);
      const o = (row * 256 + x) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  });
  return out;
}

/** Band colours for charts: steps of the same cooling curve. */
export const BAND = { lit: "#ffe0b8", fading: "#c9581f", dark: "#7a412c" } as const;
