import React, { useEffect, useRef, useState } from "react";
import { PdfFile } from "./interface";
import { Stroke } from "../../utils/reader/inkStore";
import { drawInkPicture } from "../../utils/reader/markMode";

// A small picture of a page with what's written on it, drawn when it
// scrolls into view
const PageThumb: React.FC<{
  pdf: PdfFile;
  // 0-based
  page: number;
  ink: Stroke[];
  width: number;
}> = ({ pdf, page, ink, width }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(842 / 595);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let isGone = false;
    let task: { cancel: () => void } | null = null;
    const draw = async () => {
      try {
        const source = await pdf.getPage(page + 1);
        if (isGone) return;
        const base = source.getViewport({ scale: 1 });
        setRatio(base.height / base.width);
        const pixels = width * Math.min(window.devicePixelRatio || 1, 2);
        const viewport = source.getViewport({ scale: pixels / base.width });
        element.width = Math.round(viewport.width);
        element.height = Math.round(viewport.height);
        const ctx = element.getContext("2d");
        if (!ctx) return;
        const render = source.render({ canvasContext: ctx, viewport });
        task = render;
        await render.promise;
        if (isGone) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        drawInkPicture(ctx, ink, element.width, element.height);
      } catch (error) {
        // Cancelled as it scrolled away or closed
        if (!isGone) console.error(error);
      }
    };
    const watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watcher.disconnect();
        draw();
      },
      { rootMargin: "300px" }
    );
    watcher.observe(element);
    return () => {
      isGone = true;
      watcher.disconnect();
      task?.cancel();
    };
  }, [pdf, page, ink, width]);
  return (
    <canvas ref={canvas} style={{ aspectRatio: `1 / ${ratio}` }} aria-hidden />
  );
};

export default PageThumb;
