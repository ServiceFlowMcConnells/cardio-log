import { useCallback, useLayoutEffect, useState } from "react";
import { useDesktop } from "./desktop";

/** On a laptop, charts are drawn at the real pixel width of their box, so text and strokes stay the same size
 *  however wide the column is. On a phone they keep their fixed drawing width and scale to fit. Put `ref` on the
 *  <svg> (styled width: 100%) and use `W` as the viewBox width. `ref` is a stable callback ref, so it can be
 *  combined with another one (see mergeRefs). */
export function useChartWidth(phoneW: number, minW = 280) {
  const desktop = useDesktop();
  const [el, setEl] = useState<Element | null>(null);
  const [w, setW] = useState<number | null>(null);
  const ref = useCallback((e: Element | null) => setEl(e), []);
  useLayoutEffect(() => {
    if (!desktop || !el || typeof ResizeObserver === "undefined") return;
    const set = () => { const px = Math.round(el.getBoundingClientRect().width); if (px > 0) setW(Math.max(minW, px)); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [desktop, el, minW]);
  return { ref, W: desktop && w ? w : phoneW, desktop };
}

/** One callback ref that feeds several. Keep the inputs stable (useCallback / useState setters). */
export function mergeRefs<T>(...refs: ((e: T | null) => void)[]) {
  return (e: T | null) => refs.forEach((r) => r(e));
}
