import React, { useEffect, useRef } from "react";
import { Stroke } from "../../../utils/reader/inkStore";
import { paintInk } from "../../../utils/reader/inkPaint";

// The page width the sample's line is drawn for: about what a page is on
// screen, so the sample is as thick as the ink will be
const PAGE = 640;

// A pen stroke as it will look on the page
const InkSample: React.FC<{
  ink: Pick<Stroke, "tool" | "color" | "width" | "kind" | "dash" | "isRound">;
  width: number;
  height: number;
  className?: string;
}> = ({ ink, width, height, className }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { tool, color, width: size, kind, dash, isRound } = ink;
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!canvas.current || !ctx) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.current.width = width * ratio;
    canvas.current.height = height * ratio;
    ctx.scale(ratio, ratio);
    const points: number[] = [];
    const pressures: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const at = i / 40;
      points.push(
        0.1 + at * 0.8,
        0.5 - Math.sin(at * Math.PI * 2) * (tool === "marker" ? 0.1 : 0.24)
      );
      pressures.push(0.25 + 0.6 * Math.sin(at * Math.PI));
    }
    const line = Math.min(size * PAGE, height * 0.7);
    paintInk(
      ctx,
      {
        id: "",
        tool,
        color,
        kind,
        dash,
        isRound,
        points,
        pressures,
        width: line / width,
      },
      width,
      height,
      color
    );
  }, [tool, color, size, kind, dash, isRound, width, height]);
  return (
    <canvas
      ref={canvas}
      className={"annotate-sample " + (className || "")}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
};

export default InkSample;
