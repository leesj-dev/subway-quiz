import { useEffect, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

import { MapTool, MapTools } from "@/components/MapTools";
import { createMapEngine, type MapEngineHandle } from "@/lib/mapEngine";
import type { Region } from "@/lib/regions";
import { cn } from "@/lib/utils";

/**
 * 화면 전체에 깔리는 노선도. 시계와 입력칸은 이 위에 떠 있고, 가려진 자리는
 * 엔진에 따로 알려 준다(setInsets).
 *
 * 노선도는 <object>로 따로 문서에 띄운다.
 * 큰 SVG를 페이지 HTML에 인라인하지 않아도 되고, 브라우저 캐시도 그대로 탄다.
 */
export function SubwayMap({
  region,
  mapUrl = region.mapUrl,
  enabledLines,
  onReady,
  fadeEdge,
  className,
}: {
  region: Region;
  /** 지역 노선도 대신 띄울 노선도. */
  mapUrl?: string;
  enabledLines: readonly string[];
  onReady: (engine: MapEngineHandle) => void;
  /** 왼쪽에 단이 붙어 있을 때, 넓은 화면에서 그쪽 가장자리를 흐린다. */
  fadeEdge?: boolean;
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
      const engine = await createMapEngine(svg, region, enabledLines);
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
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  // 창이 바뀌면 노선도를 다시 맞춘다.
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
      className={cn("overflow-hidden", className)}
    >
      <object
        ref={objectRef}
        data={mapUrl}
        type="image/svg+xml"
        aria-label={`${region.label} 도시철도 노선도`}
        className={cn(
          "block size-full transition-opacity duration-300",
          !loaded && "opacity-0",
        )}
      />

      {!loaded ? (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
          불러오는 중…
        </div>
      ) : null}

      {/* 테두리 대신 가장자리를 바탕색으로 흐린다. 노선이 뚝 잘려 보이지 않는다. */}
      {fadeEdge ? (
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-5 bg-linear-to-r from-background to-transparent lg:block" />
      ) : null}

      {/* 휴대폰에서는 두 손가락으로 확대한다. */}
      <MapTools vertical className="absolute right-3.5 bottom-28 hidden lg:flex">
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
