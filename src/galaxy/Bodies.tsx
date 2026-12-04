"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { makeRng } from "@/lib/rng";
import { useStore } from "@/lib/store";
import { FIELD_EXTENT, RISK_BOX, type Sim } from "./sim";
import {
  DUST_FRAG,
  DUST_VERT,
  EDGE_FRAG,
  EDGE_VERT,
  GAS_FRAG,
  GAS_VERT,
  RING_FRAG,
  RING_VERT,
  SKY_FRAG,
  SKY_VERT,
  STAR_FRAG,
  STAR_VERT,
} from "./shaders";

const ADD = {
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.AdditiveBlending,
} as const;

/** One grain per line of code, scattered around its function. */
export function Dust({ sim, share = 1 }: { sim: Sim; share?: number }) {
  const geometry = useMemo(() => {
    const rng = makeRng(77);
    const pos: number[] = [];
    const fn: number[] = [];
    const seed: number[] = [];
    for (const f of sim.u.fns) {
      const lines = Math.max(2, Math.round(f.loc * share));
      const arm = sim.u.constellations[f.constellation].arm;
      const inArm = arm >= 0 && arm < 4;
      for (let i = 0; i < lines; i++) {
        const t = rng.next();
        const s = t < 0.42 ? 1.6 : t < 0.86 ? 4.2 : 9;
        // grains are strung along the arm rather than heaped on the star
        const r = Math.hypot(f.pos[0], f.pos[2]) || 1;
        const stretch = inArm ? 1.9 : 1;
        const along = rng.gauss() * s * stretch;
        const across = rng.gauss() * s * 0.8;
        const tx = -f.pos[2] / r;
        const tz = f.pos[0] / r;
        pos.push(f.pos[0] + tx * along - tz * across, f.pos[1] + rng.gauss() * s * 0.3, f.pos[2] + tz * along + tx * across);
        fn.push(f.id);
        seed.push(rng.next());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aFn", new THREE.Float32BufferAttribute(fn, 1));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    return g;
  }, [sim, share]);

  const material = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms: sim.uniforms, ...ADD }),
    [sim],
  );
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

/** One instanced quad per function. Premultiplied, so a star can emit or occlude. */
export function Stars({ sim }: { sim: Sim }) {
  const geometry = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = sim.n;
    g.setAttribute("aFn", new THREE.InstancedBufferAttribute(Float32Array.from({ length: sim.n }, (_, i) => i), 1));
    g.setAttribute("aAgent", new THREE.InstancedBufferAttribute(Float32Array.from(sim.u.fns, (f) => (f.agent ? 1 : 0)), 1));
    return g;
  }, [sim]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: { ...sim.uniforms, uSelected: { value: -1 }, uHovered: { value: -1 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    [sim],
  );
  useFrame(() => {
    const s = useStore.getState();
    material.uniforms.uSelected.value = s.selected ?? -1;
    material.uniforms.uHovered.value = s.hovered ?? -1;
  });
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
}

/** Interstellar gas, lit only where nearby code is understood. */
export function Gas({ sim, layers = 3 }: { sim: Sim; layers?: number }) {
  const mats = useMemo(
    () =>
      Array.from({ length: layers }, (_, i) => {
        return new THREE.ShaderMaterial({
          vertexShader: GAS_VERT,
          fragmentShader: GAS_FRAG,
          uniforms: {
            uField: { value: sim.fieldTex },
            uExtent: { value: FIELD_EXTENT },
            uTime: sim.uniforms.uTime,
            uMorph: sim.uniforms.uMorph,
            uLayer: { value: i },
            uGain: { value: layers === 1 ? 0.4 : i === 1 ? 0.24 : 0.13 },
          },
          side: THREE.DoubleSide,
          ...ADD,
        });
      }),
    [sim, layers],
  );
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  return (
    <>
      {mats.map((m, i) => (
        <mesh key={i} material={m} rotation-x={-Math.PI / 2} position-y={(i - (layers - 1) / 2) * 3.2} renderOrder={1} frustumCulled={false}>
          <planeGeometry args={[FIELD_EXTENT * 2, FIELD_EXTENT * 2]} />
        </mesh>
      ))}
    </>
  );
}

/** Distant field. Not data: deliberately tiny and cold so it never reads as code. */
export function Sky({ sim }: { sim: Sim }) {
  const [geometry, material] = useMemo(() => {
    const rng = makeRng(9);
    const pos: number[] = [];
    const seed: number[] = [];
    for (let i = 0; i < 2600; i++) {
      const z = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z) * 900;
      pos.push(Math.cos(a) * r, z * 900, Math.sin(a) * r);
      seed.push(rng.next());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: { uPx: sim.uniforms.uPx }, ...ADD });
    return [g, m] as const;
  }, [sim]);
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={0} />;
}

function edgeGeometry(pairs: { a: number; b: number; con: number }[], segments: number) {
  const A: number[] = [];
  const B: number[] = [];
  const T: number[] = [];
  const C: number[] = [];
  for (const { a, b, con } of pairs) {
    for (let s = 0; s < segments; s++) {
      A.push(a, a);
      B.push(b, b);
      T.push(s / segments, (s + 1) / segments);
      C.push(con, con);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(A.length * 3), 3));
  g.setAttribute("aA", new THREE.Float32BufferAttribute(A, 1));
  g.setAttribute("aB", new THREE.Float32BufferAttribute(B, 1));
  g.setAttribute("aT", new THREE.Float32BufferAttribute(T, 1));
  g.setAttribute("aCon", new THREE.Float32BufferAttribute(C, 1));
  return g;
}

function useEdgeMaterial(sim: Sim, bend: number) {
  const m = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EDGE_VERT,
        fragmentShader: EDGE_FRAG,
        uniforms: {
          ...sim.uniforms,
          uBend: { value: bend },
          uFocusCon: { value: -1 },
          uOpacity: { value: 0 },
          uFlow: { value: 0 },
          uReveal: { value: 1 },
        },
        ...ADD,
      }),
    [sim, bend],
  );
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/** Every call in the repository, as a faint web. */
export function CallGraph({ sim }: { sim: Sim }) {
  const on = useStore((s) => s.callGraph);
  const material = useEdgeMaterial(sim, 0);
  const geometry = useMemo(
    () => edgeGeometry(sim.u.fns.flatMap((f) => f.calls.map((b) => ({ a: f.id, b, con: f.constellation }))), 1),
    [sim],
  );
  useFrame((_, dt) => {
    const u = material.uniforms.uOpacity;
    u.value += ((on ? 0.055 : 0) - u.value) * (1 - Math.exp(-dt * 4));
  });
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={1} />;
}

/** Calls in and out of the star under attention, drawn in the direction of the call. */
export function FocusCalls({ sim }: { sim: Sim }) {
  const id = useStore((s) => s.hovered ?? s.selected);
  const reduced = useStore((s) => s.reduced);
  const alive = useStore((s) => s.reading?.alive);
  const material = useEdgeMaterial(sim, 0.16);
  const geometry = useMemo(() => {
    if (id === null || !alive) return null;
    const f = sim.u.fns[id];
    const pairs = [
      ...f.calls.filter((b) => alive[b]).map((b) => ({ a: id, b, con: 0 })),
      ...f.callers.filter((a) => alive[a]).slice(0, 48).map((a) => ({ a, b: id, con: 0 })),
    ];
    return pairs.length ? edgeGeometry(pairs, 26) : null;
  }, [id, sim, alive]);
  useEffect(() => {
    material.uniforms.uReveal.value = reduced ? 1 : 0;
    return () => geometry?.dispose();
  }, [geometry, material, reduced]);
  useFrame((_, dt) => {
    const u = material.uniforms;
    u.uReveal.value = Math.min(1, u.uReveal.value + dt * 2.2);
    u.uOpacity.value = 0.32;
    u.uFlow.value = reduced ? 0 : 1;
  });
  return geometry ? <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={3} /> : null;
}

/** Constellation figures: a spanning tree over each constellation's most central stars. */
export function Figures({ sim }: { sim: Sim }) {
  const focus = useStore((s) => s.hoverCon ?? s.focus);
  const material = useEdgeMaterial(sim, 0);
  const geometry = useMemo(() => {
    const pairs: { a: number; b: number; con: number }[] = [];
    for (const c of sim.u.constellations) {
      const pts = c.fns
        .filter((i) => !sim.u.fns[i].agent)
        .sort((a, b) => sim.u.fns[b].centrality - sim.u.fns[a].centrality)
        .slice(0, 13);
      const inTree = [pts[0]];
      const rest = pts.slice(1);
      while (rest.length) {
        let best = [Infinity, 0, 0];
        for (const a of inTree) {
          rest.forEach((b, j) => {
            const p = sim.u.fns[a].pos;
            const q = sim.u.fns[b].pos;
            const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
            if (d < best[0]) best = [d, a, j];
          });
        }
        const b = rest.splice(best[2], 1)[0];
        pairs.push({ a: best[1], b, con: c.id });
        inTree.push(b);
      }
    }
    return edgeGeometry(pairs, 10);
  }, [sim]);
  useEffect(() => {
    material.uniforms.uReveal.value = 0;
  }, [focus, material]);
  useFrame((_, dt) => {
    const u = material.uniforms;
    u.uFocusCon.value = focus ?? -2;
    u.uReveal.value = Math.min(1, u.uReveal.value + dt * 1.6);
    const to = focus === null ? 0 : 0.5;
    u.uOpacity.value += (to - u.uOpacity.value) * (1 - Math.exp(-dt * 6));
    if (focus === null) u.uOpacity.value = 0;
  });
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}

/** The shell of light that leaves a star when someone explains it. */
export function Ignition({ sim }: { sim: Sim }) {
  const ref = useRef<THREE.Mesh>(null);
  const ignite = useStore((s) => s.ignite);
  const reduced = useStore((s) => s.reduced);
  const age = useRef(99);
  const material = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader: RING_VERT, fragmentShader: RING_FRAG, uniforms: { uAge: { value: 99 } }, ...ADD }),
    [],
  );
  useEffect(() => {
    if (!ignite || reduced) return;
    age.current = 0;
    sim.burst(ignite.fn);
  }, [ignite, sim, reduced]);
  useFrame(({ camera }, dt) => {
    const m = ref.current;
    if (!m) return;
    age.current += dt;
    m.visible = age.current < 3.2 && !!ignite;
    if (!m.visible || !ignite) return;
    sim.positionOf(ignite.fn, m.position);
    m.quaternion.copy(camera.quaternion);
    m.scale.setScalar(0.6 + age.current * 21);
    material.uniforms.uAge.value = age.current;
  });
  return (
    <mesh ref={ref} material={material} visible={false} frustumCulled={false} renderOrder={5}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

/** Light running along the frames of a pasted stack trace. */
export function TracePath({ sim }: { sim: Sim }) {
  const frames = useStore((s) => s.frames);
  const frame = useStore((s) => s.frame);
  const reduced = useStore((s) => s.reduced);
  const material = useEdgeMaterial(sim, 0.12);
  const geometry = useMemo(() => {
    const ids = frames.map((f) => f.fn).filter((x): x is number => x !== null);
    if (ids.length < 2) return null;
    // deepest frame first in the text, so the call order is reversed
    const order = [...ids].reverse();
    return edgeGeometry(order.slice(1).map((b, i) => ({ a: order[i], b, con: 0 })), 40);
  }, [frames]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useFrame((_, dt) => {
    const u = material.uniforms;
    const to = geometry ? (frame >= 0 ? 0.55 : 0.9) : 0;
    u.uOpacity.value += (to - u.uOpacity.value) * (1 - Math.exp(-dt * 3));
    u.uFlow.value = reduced ? 0 : 1.4;
    u.uReveal.value = 1;
  });
  return geometry ? <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={3} /> : null;
}

/** Three measured edges of the risk volume. */
export function RiskAxes({ sim }: { sim: Sim }) {
  const [geometry, material] = useMemo(() => {
    const { x, y, z } = RISK_BOX;
    const o = [-x, -y, -z];
    const pts: number[] = [];
    const seg = (a: number[], b: number[]) => pts.push(...a, ...b);
    seg(o, [x, -y, -z]);
    seg(o, [-x, y, -z]);
    seg(o, [-x, -y, z]);
    seg([x, -y, -z], [x, -y, z]);
    seg([-x, -y, z], [x, -y, z]);
    for (let i = 1; i <= 4; i++) {
      const t = -1 + (2 * i) / 4;
      seg([x * t, -y, -z], [x * t, -y, z]);
      seg([-x, -y, z * t], [x, -y, z * t]);
      seg([-x, y * t, -z], [x, y * t, -z]);
    }
    seg([x, -y, -z], [x, y, -z]);
    // the corner worth caring about
    const c = [x, y, z];
    const k = 0.45;
    seg([c[0], c[1], c[2]], [c[0] - x * k, c[1], c[2]]);
    seg([c[0], c[1], c[2]], [c[0], c[1] - y * k, c[2]]);
    seg([c[0], c[1], c[2]], [c[0], c[1], c[2] - z * k]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.LineBasicMaterial({ color: "#8b8f99", transparent: true, opacity: 0, depthWrite: false, depthTest: false });
    return [g, m] as const;
  }, []);
  useFrame(() => {
    material.opacity = Math.max(0, sim.morph - 0.5) * 0.36;
  });
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={0} />;
}
