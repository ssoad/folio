// How pens look: draws a pen or highlighter stroke on a canvas. Used for
// the ink on the page and in the page finder's pictures.

import type { Stroke } from "./inkStore";

// The felt tip is broader than a pen of the same size
const FELT_WIDTH = 1.9;
export const MARKER_OPACITY = 0.38;
export const PENCIL_OPACITY = 0.82;
export const FELT_OPACITY = 0.88;

/** The line's width, a fraction of the page's width */
export const inkWidth = (stroke: Stroke) =>
  stroke.width * (stroke.kind === "felt" ? FELT_WIDTH : 1);

export const inkOpacity = (stroke: Stroke) =>
  stroke.tool === "marker"
    ? MARKER_OPACITY
    : stroke.kind === "pencil"
      ? PENCIL_OPACITY
      : stroke.kind === "felt"
        ? FELT_OPACITY
        : 1;

/** Dash and gap lengths for a line this wide */
export const dashPattern = (stroke: Stroke, lineWidth: number) =>
  stroke.dash === "dashed"
    ? [lineWidth * 3.2, lineWidth * 2.8]
    : stroke.dash === "dotted"
      ? [0.01, lineWidth * 2.2]
      : [];

/** Pressure widens a fountain pen's line; dashes need an even one */
export const pressuresOf = (stroke: Stroke) =>
  stroke.tool === "pen" &&
  !stroke.dash &&
  (stroke.kind === undefined || stroke.kind === "fountain") &&
  stroke.pressures &&
  stroke.pressures.length * 2 === stroke.points.length &&
  stroke.points.length > 2
    ? stroke.pressures
    : undefined;
export const pressureWidth = (base: number, pressure: number) =>
  base * (0.35 + 0.9 * pressure);

// Pencil: paper shows through in specks. The specks are the same each time
// a stroke is drawn.
const GRAIN = 96;
const grains = new Map<string, HTMLCanvasElement>();
const pencilGrain = (color: string) => {
  const known = grains.get(color);
  if (known) return known;
  const tile = document.createElement("canvas");
  tile.width = GRAIN;
  tile.height = GRAIN;
  const ctx = tile.getContext("2d");
  if (ctx) {
    let seed = 20;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, GRAIN, GRAIN);
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.15 + random() * 0.55).toFixed(2)})`;
      ctx.fillRect(random() * GRAIN, random() * GRAIN, 1.1, 1.1);
    }
  }
  if (grains.size > 24) grains.clear();
  grains.set(color, tile);
  return tile;
};

/** Draws the stroke on a page shown w by h, in this colour */
export const paintInk = (
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  w: number,
  h: number,
  color: string
) => {
  const pts = stroke.points;
  if (pts.length < 2) return;
  ctx.save();
  const paint =
    stroke.kind === "pencil"
      ? ctx.createPattern(pencilGrain(color), "repeat") || color
      : color;
  ctx.strokeStyle = paint;
  ctx.fillStyle = paint;
  ctx.lineWidth = Math.max(stroke.tool === "marker" ? 1 : 0.6, inkWidth(stroke) * w);
  ctx.lineCap = stroke.tool === "marker" && !stroke.isRound ? "butt" : "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = inkOpacity(stroke);
  const x = (i: number) => pts[i] * w;
  const y = (i: number) => pts[i + 1] * h;
  const last = pts.length - 2;
  const pressures = pressuresOf(stroke);
  if (pts.length === 2) {
    ctx.beginPath();
    ctx.arc(x(0), y(0), ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (pressures) {
    // From the middle of one piece to the middle of the next, each as wide
    // as the pen was pressed there
    const base = ctx.lineWidth;
    let fromX = x(0);
    let fromY = y(0);
    for (let i = 0; i <= last; i += 2) {
      const toX = i === last ? x(last) : (x(i) + x(i + 2)) / 2;
      const toY = i === last ? y(last) : (y(i) + y(i + 2)) / 2;
      ctx.lineWidth = Math.max(0.5, pressureWidth(base, pressures[i / 2]));
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.quadraticCurveTo(x(i), y(i), toX, toY);
      ctx.stroke();
      fromX = toX;
      fromY = toY;
    }
  } else {
    // Smoothed through the midpoints, so fast strokes aren't jagged
    ctx.setLineDash(dashPattern(stroke, ctx.lineWidth));
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    for (let i = 2; i < last; i += 2) {
      ctx.quadraticCurveTo(
        x(i),
        y(i),
        (x(i) + x(i + 2)) / 2,
        (y(i) + y(i + 2)) / 2
      );
    }
    ctx.lineTo(x(last), y(last));
    ctx.stroke();
  }
  ctx.restore();
};
