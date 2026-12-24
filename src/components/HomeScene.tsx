"use client";

import { useEffect, useRef, type RefObject } from "react";

import { createHomeScene } from "@/lib/homeScene";
import type { RegionId } from "@/lib/regions";

/** 고른 지역의 노선도를 눕혀 확대하고 열차가 다니게 한 배경. 정보는 없으므로 보조기기에는 숨긴다. */
export function HomeScene({
  region,
  titleRef,
  controlsRef,
}: {
  region: RegionId;
  titleRef: RefObject<HTMLElement | null>;
  controlsRef: RefObject<HTMLElement | null>;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLCanvasElement>(null);
  const airRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ReturnType<typeof createHomeScene> | null>(null);

  useEffect(() => {
    const [stage, ground, air] = [stageRef.current, groundRef.current, airRef.current];
    const [title, controls] = [titleRef.current, controlsRef.current];
    if (!stage || !ground || !air || !title || !controls) return;
    const scene = createHomeScene(stage, ground, air, { title, controls });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [titleRef, controlsRef]);

  useEffect(() => {
    void sceneRef.current?.show(region);
  }, [region]);

  return (
    <div
      ref={stageRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 overflow-hidden bg-background text-foreground"
    >
      <canvas ref={groundRef} className="absolute max-w-none" />
      <canvas ref={airRef} className="absolute inset-0 size-full" />
    </div>
  );
}
