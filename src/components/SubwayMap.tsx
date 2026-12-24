"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

import { MapTool, MapTools } from "@/components/MapTools";
import { createMapEngine, type MapEngineHandle } from "@/lib/mapEngine";
import type { Region } from "@/lib/regions";
import { cn } from "@/lib/utils";

/**
 * 노선도는 <object>로 따로 문서에 띄운다.
 * 큰 SVG를 페이지 HTML에 인라인하지 않아도 되고, 브라우저 캐시도 그대로 탄다.
 */
export function SubwayMap({
  region,
  enabledLines,
  onReady,
  className,
}: {
  region: Region;
  enabledLines: readonly string[];
  onReady: (engine: MapEngineHandle) => void;
  className?: string;
}) {
  const objectRef = useRef<HTMLObjectElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngineHandle | null>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const object = objectRef.current;
    if (!object) return;

    let disposed = false;

    const boot = async () => {
      const svg = object.contentDocument?.querySelector("svg");
      if (disposed || !svg) return;
      const engine = await createMapEngine(svg as SVGSVGElement, region, enabledLines);
      if (disposed) {
        engine.destroy();
        return;
      }
      engineRef.current = engine;
      engine.setDark(document.documentElement.classList.contains("dark"));
      setLoaded(true);
      onReadyRef.current(engine);
    };

    const onLoad = () => void boot();

    // 캐시에서 즉시 올라오면 load 이벤트를 이미 놓쳤을 수 있다.
    if (object.contentDocument?.querySelector("svg")) void boot();
    else object.addEventListener("load", onLoad);

    return () => {
      disposed = true;
      object.removeEventListener("load", onLoad);
      engineRef.current?.destroy();
      engineRef.current = null;
    };
    // enabledLines는 판이 시작될 때 확정된다. 바뀌면 key로 통째 remount된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  // 패널이 열리고 닫히거나 창이 바뀌면 노선도를 다시 맞춘다.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => engineRef.current?.resize());
    });
    observer.observe(wrap);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  // 테마는 html 클래스로만 바뀐다. 노선도는 따로 떨어진 문서라 직접 전해 줘야 한다.
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() =>
      engineRef.current?.setDark(root.classList.contains("dark")),
    );
    observer.observe(root, { attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={wrapRef}
      // 넓은 화면에서는 오른쪽 버튼 자리를 비워 노선 끝이 버튼 밑에 깔리지 않게 한다.
      className={cn("relative overflow-hidden lg:pr-[72px]", className)}
    >
      <object
        ref={objectRef}
        data={region.mapUrl}
        type="image/svg+xml"
        aria-label={`${region.label} 도시철도 노선도`}
        className="block size-full"
      />

      {!loaded ? (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
          노선도를 불러오는 중…
        </div>
      ) : null}

      {/* 테두리 대신 가장자리를 바탕색으로 흐린다. 노선이 뚝 잘려 보이지 않는다. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-linear-to-b from-background to-transparent lg:hidden" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-4 bg-linear-to-r from-background to-transparent lg:block" />
      <div className="pointer-events-none absolute inset-y-0 right-[72px] hidden w-4 bg-linear-to-l from-background to-transparent lg:block" />

      {/* 휴대폰에서는 두 손가락으로 확대한다. */}
      <MapTools vertical className="absolute right-3.5 bottom-3 hidden lg:flex">
        <MapTool label="확대" onClick={() => engineRef.current?.zoomIn()}>
          <Plus className="size-5" />
        </MapTool>
        <MapTool label="축소" onClick={() => engineRef.current?.zoomOut()}>
          <Minus className="size-5" />
        </MapTool>
        <MapTool label="전체 보기" onClick={() => engineRef.current?.resetZoom()}>
          <Maximize2 className="size-[18px]" />
        </MapTool>
      </MapTools>
    </div>
  );
}
