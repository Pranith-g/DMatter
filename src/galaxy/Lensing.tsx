"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Effect } from "postprocessing";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import type { Sim } from "./sim";
import { LENS_COUNT, LENS_FRAG } from "./shaders";

class LensingEffect extends Effect {
  constructor() {
    super("LensingEffect", LENS_FRAG, {
      uniforms: new Map<string, THREE.Uniform>([
        ["uLens", new THREE.Uniform(Array.from({ length: LENS_COUNT }, () => new THREE.Vector4(0, 0, 0.01, 0)))],
        ["uAspect", new THREE.Uniform(1)],
      ]),
    });
  }
}

const v = new THREE.Vector3();

/**
 * Dark mass is drawn the way it is found: by bending whatever lies behind it.
 * Slots keep their identity between frames so lenses grow and fade rather than jump.
 */
export function Lensing({ sim }: { sim: Sim }) {
  const effect = useMemo(() => new LensingEffect(), []);
  const size = useThree((s) => s.size);
  const slots = useMemo(() => Array.from({ length: LENS_COUNT }, () => ({ fn: -1, mass: 0, target: 0 })), []);
  useEffect(() => () => effect.dispose(), [effect]);

  useFrame(({ camera }, dt) => {
    const s = useStore.getState();
    const enabled =
      s.phase === "ready" && s.lens === "understanding" && s.view !== "signals" && s.view !== "risk" ? 1 : 0;
    const wells = s.wells;
    for (const slot of slots) slot.target = 0;
    for (const w of wells) {
      let slot = slots.find((x) => x.fn === w.fn) ?? null;
      if (!slot) {
        slot = slots.find((x) => x.fn < 0 || (x.mass < 0.02 && !wells.some((q) => q.fn === x.fn))) ?? null;
        if (!slot) continue;
        slot.fn = w.fn;
      }
      slot.target = w.mass;
    }
    const uLens = effect.uniforms.get("uLens")!.value as THREE.Vector4[];
    effect.uniforms.get("uAspect")!.value = size.width / size.height;
    const k = s.reduced ? 1 : 1 - Math.exp(-dt * 2.2);
    const cam = camera as THREE.PerspectiveCamera;
    slots.forEach((slot, i) => {
      slot.mass += (slot.target * enabled - slot.mass) * k;
      const l = uLens[i];
      if (slot.fn < 0 || slot.mass < 0.01) {
        l.w = 0;
        return;
      }
      sim.positionOf(slot.fn, v);
      const dist = v.distanceTo(cam.position);
      v.project(cam);
      if (v.z > 1) {
        l.w = 0;
        return;
      }
      // Einstein radius grows with the square root of mass
      const world = 2.0 + Math.sqrt(slot.mass) * 1.7;
      let e = (world / (dist * 2 * Math.tan((cam.fov * Math.PI) / 360))) as number;
      e = Math.min(0.058, Math.max(0.012, e));
      // fade when nearly on top of it, so a star under inspection stays readable
      const near = THREE.MathUtils.smoothstep(dist, 18, 60);
      const breathe = s.reduced ? 1 : 1 + 0.05 * Math.sin(sim.time * 1.1 + i * 2.1);
      l.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, e * breathe, Math.min(1, slot.mass * 1.4) * near * (1 - sim.morph));
    });
  });

  return <primitive object={effect} dispose={null} />;
}
