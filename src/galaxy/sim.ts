import * as THREE from "three";
import { LENS_ORDER, rampTextureData } from "@/lib/ramps";
import type { Reading } from "@/lib/engine";
import type { Lens, Universe } from "@/lib/types";
import type { Wave } from "@/lib/store";

const W = 64;
const FIELD = 96;
const FIELD_EXTENT = 150; // world half-width covered by the gas field

export const RISK_BOX = { x: 62, y: 38, z: 58 };

/**
 * Per-star state on the CPU, mirrored into small textures every shader samples.
 * 2.5k stars means the whole repository animates by uploading one 64x40 texture.
 *
 * state: r colour coordinate, g luminance, b understanding, a visibility
 * place: xyz galaxy position, w = floor(churn * 255) + centrality
 */
export class Sim {
  readonly n: number;
  readonly stateTex: THREE.DataTexture;
  readonly placeTex: THREE.DataTexture;
  readonly rampTex: THREE.DataTexture;
  readonly fieldTex: THREE.DataTexture;
  readonly size: THREE.Vector2;

  readonly cur: Float32Array;
  private tgt: Float32Array;
  private t0: Float32Array;
  private flash: Float32Array;
  private flashAt: Float32Array;
  private active = true;
  private fieldClock = 0;
  private ramp: Uint8Array;

  morph = 0;
  morphTarget = 0;
  rowA = 0;
  rowB = 0;
  rowMix = 1;
  time = 0;
  /** shared uniforms, updated once per frame */
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(readonly u: Universe) {
    this.n = u.fns.length;
    const h = Math.ceil(this.n / W);
    this.size = new THREE.Vector2(W, h);
    this.cur = new Float32Array(W * h * 4);
    this.tgt = new Float32Array(W * h * 4);
    this.t0 = new Float32Array(this.n);
    this.flash = new Float32Array(this.n);
    this.flashAt = new Float32Array(this.n).fill(-1);

    const place = new Float32Array(W * h * 4);
    u.fns.forEach((f, i) => {
      place.set([f.pos[0], f.pos[1], f.pos[2], Math.floor(f.churn * 255) + Math.min(0.999, f.centrality)], i * 4);
    });

    const tex = (data: Float32Array) => {
      const t = new THREE.DataTexture(data, W, h, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      return t;
    };
    this.stateTex = tex(this.cur);
    this.placeTex = tex(place);

    this.ramp = rampTextureData();
    this.rampTex = new THREE.DataTexture(this.ramp, 256, 4, THREE.RGBAFormat);
    this.rampTex.magFilter = this.rampTex.minFilter = THREE.LinearFilter;
    this.rampTex.needsUpdate = true;

    this.fieldTex = new THREE.DataTexture(new Uint8Array(FIELD * FIELD * 4), FIELD, FIELD, THREE.RGBAFormat);
    this.fieldTex.magFilter = this.fieldTex.minFilter = THREE.LinearFilter;

    this.uniforms = {
      uState: { value: this.stateTex },
      uPlace: { value: this.placeTex },
      uRamp: { value: this.rampTex },
      uStateW: { value: W },
      uMorph: { value: 0 },
      uRowA: { value: 0 },
      uRowB: { value: 0 },
      uRowMix: { value: 1 },
      uTime: { value: 0 },
      uPx: { value: 1 },
      uProj: { value: 1 },
      uDark: { value: 0 },
      uBox: { value: new THREE.Vector3(RISK_BOX.x, RISK_BOX.y, RISK_BOX.z) },
    };
  }

  setTargets(r: Reading, lens: Lens, focus: number | null, wave: Wave, instant: boolean) {
    const row = LENS_ORDER.indexOf(lens);
    if (row !== this.rowB) {
      this.rowA = this.rowB;
      this.rowB = row;
      this.rowMix = instant ? 1 : 0;
    }
    const { u, tgt, n } = this;
    for (let i = 0; i < n; i++) {
      const f = u.fns[i];
      const o = i * 4;
      const l = r.light[i];
      let color = l;
      let lum = 0.04 + Math.pow(l, 1.7) * 1.05;
      if (lens === "authorship") {
        color = 0.5;
        lum = 0.62 + f.centrality * 0.35;
      } else if (lens === "provenance") {
        color = f.ai;
        lum = 0.3 + Math.abs(f.ai - 0.5) * 0.7;
      } else if (lens === "churn") {
        color = f.churn;
        lum = 0.06 + Math.pow(f.churn, 2.2) * 0.95;
      }
      const vis = r.alive[i] ? (focus === null || f.constellation === focus ? 1 : 0.14) : 0;
      tgt[o] = color;
      tgt[o + 1] = lum;
      tgt[o + 2] = l;
      tgt[o + 3] = vis;
      let delay = 0;
      if (!instant && wave.origin && wave.speed > 0) {
        delay = Math.hypot(f.pos[0] - wave.origin[0], f.pos[1] - wave.origin[1], f.pos[2] - wave.origin[2]) / wave.speed;
      }
      this.t0[i] = this.time + delay;
      if (instant) {
        this.cur.set(tgt.subarray(o, o + 4), o);
      }
    }
    this.active = true;
  }

  /** Light leaving a star and reaching its neighbours at finite speed. */
  burst(fn: number, speed = 42, reach = 70) {
    const p = this.u.fns[fn].pos;
    this.u.fns.forEach((f, i) => {
      const d = Math.hypot(f.pos[0] - p[0], f.pos[1] - p[1], f.pos[2] - p[2]);
      if (d > reach) return;
      this.flashAt[i] = this.time + d / speed;
      this.flash[i] = i === fn ? 9 : 1.1 * (1 - d / reach);
    });
    this.active = true;
  }

  tick(dt: number, reduced: boolean) {
    this.time += dt;
    const step = Math.min(dt, 0.05);
    this.morph += (this.morphTarget - this.morph) * (reduced ? 1 : 1 - Math.exp(-step * 2.6));
    if (Math.abs(this.morph - this.morphTarget) < 0.0005) this.morph = this.morphTarget;
    this.rowMix = Math.min(1, this.rowMix + step * 1.1);

    const un = this.uniforms;
    un.uMorph.value = this.morph;
    un.uRowA.value = (this.rowA + 0.5) / 4;
    un.uRowB.value = (this.rowB + 0.5) / 4;
    un.uRowMix.value = this.rowMix;
    un.uTime.value = this.time;
    const dark = (this.rowA === 0 ? 1 - this.rowMix : 0) + (this.rowB === 0 ? this.rowMix : 0);
    un.uDark.value = this.rowA === this.rowB ? (this.rowB === 0 ? 1 : 0) : dark;

    if (this.active) {
      const { cur, tgt, n, t0 } = this;
      const k = reduced ? 1 : 1 - Math.exp(-step * 4.2);
      let moving = false;
      for (let i = 0; i < n; i++) {
        if (this.time < t0[i]) {
          moving = true;
          continue;
        }
        const o = i * 4;
        for (let c = 0; c < 4; c++) {
          const d = tgt[o + c] - cur[o + c];
          if (d > 0.0008 || d < -0.0008) {
            cur[o + c] += d * k;
            moving = true;
          } else cur[o + c] = tgt[o + c];
        }
        if (this.flashAt[i] >= 0) {
          moving = true;
          const age = this.time - this.flashAt[i];
          if (age > 0) {
            cur[o + 1] = tgt[o + 1] + this.flash[i] * Math.exp(-age * 2.4);
            if (age > 3) this.flashAt[i] = -1;
          }
        }
      }
      this.stateTex.needsUpdate = true;
      this.fieldClock -= step;
      if (this.fieldClock <= 0 || !moving) {
        this.splat();
        this.fieldClock = 0.1;
      }
      this.active = moving;
    }
  }

  /** Rebuild the gas light field from current star state. */
  private splat() {
    const acc = new Float32Array(FIELD * FIELD * 4);
    const R = 3;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      const vis = this.cur[o + 3];
      if (vis < 0.02) continue;
      const p = this.u.fns[i].pos;
      if (Math.abs(p[1]) > 9) continue; // satellites sit off the plane and have no gas
      const gx = ((p[0] / FIELD_EXTENT) * 0.5 + 0.5) * FIELD;
      const gz = ((p[2] / FIELD_EXTENT) * 0.5 + 0.5) * FIELD;
      const t = Math.min(255, Math.max(0, Math.round(this.cur[o] * 255)));
      const a = (Math.round(this.rowA) * 256 + t) * 4;
      const b = (Math.round(this.rowB) * 256 + t) * 4;
      const m = this.rowMix;
      const lum = Math.min(1.6, this.cur[o + 1]) * vis;
      const cr = this.ramp[a] * (1 - m) + this.ramp[b] * m;
      const cg = this.ramp[a + 1] * (1 - m) + this.ramp[b + 1] * m;
      const cb = this.ramp[a + 2] * (1 - m) + this.ramp[b + 2] * m;
      const x0 = Math.floor(gx);
      const z0 = Math.floor(gz);
      for (let z = -R; z <= R; z++) {
        for (let x = -R; x <= R; x++) {
          const X = x0 + x;
          const Z = z0 + z;
          if (X < 0 || Z < 0 || X >= FIELD || Z >= FIELD) continue;
          const dx = X + 0.5 - gx;
          const dz = Z + 0.5 - gz;
          const w = Math.exp(-(dx * dx + dz * dz) / 3.2);
          const q = (Z * FIELD + X) * 4;
          acc[q] += cr * lum * w;
          acc[q + 1] += cg * lum * w;
          acc[q + 2] += cb * lum * w;
          acc[q + 3] += 60 * w * vis;
        }
      }
    }
    const out = this.fieldTex.image.data as Uint8Array;
    for (let i = 0; i < acc.length; i++) out[i] = 255 * (1 - Math.exp(-acc[i] / 1500));
    this.fieldTex.needsUpdate = true;
  }

  positionOf(i: number, out: THREE.Vector3): THREE.Vector3 {
    const f = this.u.fns[i];
    const m = this.morph * this.morph * (3 - 2 * this.morph);
    const light = this.cur[i * 4 + 2];
    out.set(
      f.pos[0] + ((0.5 - light) * 2 * RISK_BOX.x - f.pos[0]) * m,
      f.pos[1] + ((f.centrality - 0.5) * 2 * RISK_BOX.y - f.pos[1]) * m,
      f.pos[2] + ((f.churn - 0.5) * 2 * RISK_BOX.z - f.pos[2]) * m,
    );
    return out;
  }

  visible(i: number) {
    return this.cur[i * 4 + 3] > 0.05;
  }

  dispose() {
    this.stateTex.dispose();
    this.placeTex.dispose();
    this.rampTex.dispose();
    this.fieldTex.dispose();
  }
}

export { FIELD_EXTENT };
