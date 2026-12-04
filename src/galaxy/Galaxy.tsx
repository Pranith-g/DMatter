"use client";

import { Component, useEffect, useMemo, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { useStore } from "@/lib/store";
import { bridge } from "./bridge";
import { CallGraph, Dust, Figures, FocusCalls, Gas, Ignition, RiskAxes, Sky, Stars, TracePath } from "./Bodies";
import { FlatMap } from "./FlatMap";
import { LabelDriver } from "./Labels";
import { Lensing } from "./Lensing";
import { Rig } from "./Rig";
import { Sim } from "./sim";

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function hasWebGL2() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export default function Galaxy() {
  const universe = useStore((s) => s.universe);
  const quality = useStore((s) => s.quality);
  const [supported] = useState(() => hasWebGL2() && !new URLSearchParams(location.search).has("flat"));
  const [lost, setLost] = useState(false);
  const [tier, setTier] = useState(1); // 0 low, 1 mid, 2 high

  const sim = useMemo(() => (universe ? new Sim(universe) : null), [universe]);
  useEffect(() => {
    bridge.sim = sim;
    return () => sim?.dispose();
  }, [sim]);

  if (!universe || !sim) return null;
  if (!supported || lost) return <FlatMap lost={lost} />;

  const level = quality === "high" ? 2 : quality === "low" ? 0 : tier;
  const small = typeof window !== "undefined" && window.innerWidth < 760;
  const dpr = level === 2 ? Math.min(window.devicePixelRatio, 2) : level === 1 ? Math.min(window.devicePixelRatio, 1.25) : 0.85;

  return (
    <Boundary fallback={<FlatMap lost />}>
      <Canvas
        aria-hidden="true"
        flat
        dpr={dpr}
        camera={{ fov: 38, near: 1, far: 2400, position: [0, 190, 260] }}
        gl={{ antialias: false, stencil: false, depth: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.setClearColor("#040507");
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            setLost(true);
          });
        }}
      >
        {quality === "auto" && (
          <PerformanceMonitor
            bounds={() => [30, 54]}
            flipflops={3}
            onDecline={() => setTier((t) => Math.max(0, t - 1))}
            onIncline={() => setTier((t) => Math.min(2, t + 1))}
            onFallback={() => setTier(0)}
          />
        )}
        <Rig sim={sim} />
        <Sky sim={sim} />
        <Gas sim={sim} layers={level === 0 ? 1 : 3} />
        <RiskAxes sim={sim} />
        <CallGraph sim={sim} />
        <Dust sim={sim} share={small ? 0.4 : 1} />
        <Figures sim={sim} />
        <FocusCalls sim={sim} />
        <TracePath sim={sim} />
        <Stars sim={sim} />
        <Ignition sim={sim} />
        <LabelDriver sim={sim} />
        <EffectComposer multisampling={0} enableNormalPass={false} stencilBuffer={false} depthBuffer={false}>
          <Lensing sim={sim} />
          <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.4} intensity={level === 0 ? 0.4 : 0.55} radius={0.74} levels={level === 0 ? 5 : 7} />
          <Vignette offset={0.28} darkness={0.55} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Noise premultiply blendFunction={BlendFunction.ADD} opacity={0.22} />
        </EffectComposer>
      </Canvas>
    </Boundary>
  );
}
