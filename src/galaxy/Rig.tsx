"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import * as THREE from "three";
import { useStore, type Insets } from "@/lib/store";
import type { View } from "@/lib/types";
import { bridge } from "./bridge";
import type { Sim } from "./sim";

const FOV = 38;
const TAN = Math.tan((FOV * Math.PI) / 360);

interface Pose {
  target: [number, number, number];
  /** degrees */
  azimuth: number;
  elevation: number;
  /** world units that must fit across and up the free area */
  fitW: number;
  fitH: number;
}

const POSES: Record<View, Pose> = {
  observe: { target: [0, 0, 9], azimuth: 18, elevation: 43, fitW: 204, fitH: 148 },
  risk: { target: [0, -2, 0], azimuth: 34, elevation: 20, fitW: 188, fitH: 116 },
  departure: { target: [0, 0, 4], azimuth: -8, elevation: 56, fitW: 224, fitH: 176 },
  incident: { target: [0, 0, 6], azimuth: -24, elevation: 32, fitW: 224, fitH: 138 },
  review: { target: [0, 0, 5], azimuth: 12, elevation: 38, fitW: 216, fitH: 144 },
  signals: { target: [0, 0, 0], azimuth: 8, elevation: 6.5, fitW: 236, fitH: 58 },
};

function poseDistance(pose: Pose, w: number, h: number, i: Insets) {
  const availW = Math.max(240, w - i.l - i.r);
  const availH = Math.max(180, h - i.t - i.b);
  // portrait screens cannot fit the whole disc without shrinking it to nothing; let it bleed
  const bleed = availW < 600 ? 0.62 : 1;
  const dW = ((pose.fitW * bleed) * h) / (2 * TAN * availW);
  const dH = (pose.fitH * h) / (2 * TAN * availH);
  return Math.max(dW, dH);
}

function poseEye(pose: Pose, d: number, out: THREE.Vector3) {
  const az = (pose.azimuth * Math.PI) / 180;
  const el = (pose.elevation * Math.PI) / 180;
  return out.set(
    pose.target[0] + Math.sin(az) * Math.cos(el) * d,
    pose.target[1] + Math.sin(el) * d,
    pose.target[2] + Math.cos(az) * Math.cos(el) * d,
  );
}

const eye = new THREE.Vector3();
const p = new THREE.Vector3();

export function Rig({ sim }: { sim: Sim }) {
  const ref = useRef<CameraControls>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const offset = useRef({ x: 0, y: 0 });
  const intro = useRef(false);

  const cam = useStore((s) => s.camera);
  const view = useStore((s) => s.view);
  const phase = useStore((s) => s.phase);
  const insets = useStore((s) => s.insets);

  /* sim targets follow the store */
  useEffect(() => {
    const push = (first: boolean) => {
      const s = useStore.getState();
      if (!s.reading) return;
      const lens = s.phase === "authored" ? "authorship" : s.lens;
      sim.setTargets(s.reading, lens, s.focus, s.wave, first || s.reduced);
      sim.morphTarget = s.view === "risk" ? 1 : 0;
    };
    push(true);
    let prev = useStore.getState();
    return useStore.subscribe((s) => {
      if (s.reading !== prev.reading || s.lens !== prev.lens || s.focus !== prev.focus || s.phase !== prev.phase || s.view !== prev.view) {
        if (s.phase === "draining" && prev.phase === "authored") {
          sim.setTargets(s.reading!, s.lens, s.focus, { origin: [0, 0, 0], speed: 62 }, s.reduced);
        } else push(false);
      }
      prev = s;
    });
  }, [sim]);

  const goPose = (smooth: boolean, time = 1.1) => {
    const c = ref.current;
    if (!c) return;
    const { view: v, insets: i, reduced } = useStore.getState();
    const pose = POSES[v];
    poseEye(pose, poseDistance(pose, size.width, size.height, i), eye);
    c.smoothTime = time;
    void c.setLookAt(eye.x, eye.y, eye.z, ...pose.target, smooth && !reduced);
  };

  /* arrival: a long, slow approach */
  useEffect(() => {
    const c = ref.current;
    if (!c || intro.current || phase === "loading") return;
    intro.current = true;
    const pose: Pose = { ...POSES[useStore.getState().view], azimuth: POSES[view].azimuth - 40, elevation: 64, fitW: 330, fitH: 250 };
    poseEye(pose, poseDistance(pose, size.width, size.height, { l: 0, r: 0, t: 0, b: 0 }), eye);
    void c.setLookAt(eye.x, eye.y, eye.z, 0, 0, 0, false);
    if (phase === "ready") goPose(true, 1.2);
    else {
      const near: Pose = { ...POSES.observe, elevation: 46, azimuth: 0, fitW: 210, fitH: 150 };
      poseEye(near, poseDistance(near, size.width, size.height, { l: 0, r: 0, t: 0, b: 0 }), eye);
      c.smoothTime = 2.6;
      void c.setLookAt(eye.x, eye.y, eye.z, 0, 0, 0, true);
    }
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase === "ready" && intro.current) goPose(true, 1.3);
  }, [view, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const settled = useRef(false);
  useEffect(() => {
    if (phase !== "ready") return;
    const s = useStore.getState();
    // re-frame only if the user has not taken the camera somewhere
    if (s.selected === null && s.focus === null) goPose(settled.current, 0.5);
    settled.current = true;
  }, [size.width, size.height, insets]); // eslint-disable-line react-hooks/exhaustive-deps

  /* commands */
  useEffect(() => {
    const c = ref.current;
    const s = useStore.getState();
    if (!c || !s.universe || cam.n === 0) return;
    const { cmd } = cam;
    const smooth = !s.reduced;
    if (cmd.kind === "home") goPose(true, 0.9);
    else if (cmd.kind === "zoom") {
      c.smoothTime = 0.25;
      void c.dolly(c.distance * cmd.by, smooth);
    } else if (cmd.kind === "constellation") {
      const con = s.universe.constellations[cmd.id];
      const reach = Math.max(16, con.radius) * 2.8;
      const pose: Pose = { target: con.center, azimuth: (c.azimuthAngle * 180) / Math.PI, elevation: 38, fitW: reach * 1.5, fitH: reach };
      poseEye(pose, poseDistance(pose, size.width, size.height, s.insets), eye);
      c.smoothTime = 0.75;
      void c.setLookAt(eye.x, eye.y, eye.z, ...con.center, smooth);
    } else if (cmd.kind === "star") {
      sim.positionOf(cmd.fn, p);
      const target: [number, number, number] = [p.x, p.y, p.z];
      const reach = cmd.close ? 22 : 46;
      const wanted: Pose = {
        target,
        azimuth: (c.azimuthAngle * 180) / Math.PI + (cmd.close ? 22 : 8),
        elevation: s.view === "risk" ? 14 : cmd.close ? 22 : 30,
        fitW: reach * 1.4,
        fitH: reach,
      };
      const d = poseDistance(wanted, size.width, size.height, s.insets);
      poseEye(wanted, cmd.close ? d : Math.min(Math.max(d, 60), c.distance), eye);
      c.smoothTime = cmd.close ? 0.85 : 0.6;
      void c.setLookAt(eye.x, eye.y, eye.z, ...target, smooth);
    }
  }, [cam]); // eslint-disable-line react-hooks/exhaustive-deps

  /* pointer */
  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number } | null = null;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const move = (e: PointerEvent) => {
      bridge.pointer = local(e);
      bridge.pointerDirty = true;
      if (down && Math.hypot(bridge.pointer.x - down.x, bridge.pointer.y - down.y) > 5) bridge.dragging = true;
      if (down) bridge.lastInput = performance.now();
    };
    const leave = () => {
      bridge.pointer = null;
      useStore.getState().hover(null);
    };
    const press = (e: PointerEvent) => {
      down = local(e);
      bridge.dragging = false;
      bridge.lastInput = performance.now();
      if (!useStore.getState().touched) useStore.getState().set({ touched: true });
    };
    const release = (e: PointerEvent) => {
      const at = local(e);
      if (down && !bridge.dragging && useStore.getState().phase === "ready") {
        const hit = pick(at.x, at.y, e.pointerType === "touch" ? 26 : 15);
        const s = useStore.getState();
        if (hit !== null) s.select(hit);
        else if (s.selected !== null) s.select(null);
        else if (s.focus !== null) s.setFocus(null);
      }
      down = null;
      bridge.dragging = false;
    };
    const dbl = () => {
      const s = useStore.getState();
      if (s.selected !== null) s.fly({ kind: "star", fn: s.selected, close: true });
    };
    const wheel = () => (bridge.lastInput = performance.now());
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    el.addEventListener("dblclick", dbl);
    el.addEventListener("wheel", wheel, { passive: true });
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("wheel", wheel);
    };
  }, [gl, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (x: number, y: number, reach: number): number | null => {
    let best: number | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < sim.n; i++) {
      if (sim.cur[i * 4 + 3] < 0.5) continue;
      sim.positionOf(i, p).project(camera);
      if (p.z > 1) continue;
      const sx = (p.x * 0.5 + 0.5) * size.width;
      const sy = (-p.y * 0.5 + 0.5) * size.height;
      const d = Math.hypot(sx - x, sy - y);
      if (d > reach) continue;
      // prefer what carries more weight when several stars are under the pointer
      const score = d - sim.u.fns[i].centrality * 5;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  useFrame((state, dt) => {
    const s = useStore.getState();
    const c = ref.current;
    sim.tick(dt, s.reduced);
    const un = sim.uniforms;
    un.uPx.value = state.gl.getPixelRatio();
    un.uProj.value = (size.height * un.uPx.value) / (2 * TAN);

    // the scene is centred in whatever the panels leave free
    const arriving = s.phase !== "ready";
    const tx = arriving ? 0 : (s.insets.r - s.insets.l) / 2;
    const ty = arriving ? 0 : (s.insets.b - s.insets.t) / 2;
    const k = s.reduced ? 1 : 1 - Math.exp(-dt * 3.4);
    offset.current.x += (tx - offset.current.x) * k;
    offset.current.y += (ty - offset.current.y) * k;
    camera.setViewOffset(size.width, size.height, offset.current.x, offset.current.y, size.width, size.height);
    // labels, lenses and picking all project this frame, so they need this frame's camera
    camera.updateMatrixWorld();

    if (c && !s.reduced) {
      const idle = performance.now() - bridge.lastInput > 5000;
      const still = s.selected === null && s.focus === null && s.hovered === null && s.view !== "risk";
      // nudge the goal, not the pose: setting the angle directly would cancel a flight in progress
      if (arriving) void c.rotate(dt * 0.035, 0, true);
      else if (idle && still) void c.rotate(dt * 0.012, 0, true);
    }

    if (bridge.pointerDirty && !bridge.dragging && s.phase === "ready") {
      bridge.pointerDirty = false;
      if (bridge.pointer) s.hover(pick(bridge.pointer.x, bridge.pointer.y, 11));
      gl.domElement.style.cursor = useStore.getState().hovered !== null ? "pointer" : "grab";
    }
  });

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={14}
      maxDistance={620}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2 + 0.12}
      draggingSmoothTime={0.12}
      dollySpeed={0.6}
    />
  );
}
