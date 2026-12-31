// The shape tool: a line, arrow, rectangle, ellipse or triangle dragged
// from one corner to the other, as the points of a pen stroke (0..1 of the
// page), so it erases, moves and exports like any other ink.

export type ShapeKind = "line" | "arrow" | "rectangle" | "ellipse" | "triangle";

type Point = [number, number];

// Strokes are smoothed through the middle of each piece; a corner given
// twice stays sharp
const sharp = (corners: Point[]) =>
  corners.flatMap((corner, i) =>
    i === 0 || i === corners.length - 1 ? corner : [...corner, ...corner]
  );

export const shapePoints = (
  kind: ShapeKind,
  from: Point,
  to: Point,
  pageWidth: number,
  pageHeight: number,
  // Shift: a square, a circle, or a line at a multiple of 45°
  isRegular = false
): number[] => {
  const ax = from[0] * pageWidth;
  const ay = from[1] * pageHeight;
  let bx = to[0] * pageWidth;
  let by = to[1] * pageHeight;
  const length = Math.hypot(bx - ax, by - ay);
  const angle = Math.atan2(by - ay, bx - ax);
  if (kind === "line" || kind === "arrow") {
    const step = Math.PI / 4;
    const snapped = Math.round(angle / step) * step;
    // Nearly level or upright lines are meant to be exactly so
    const isNear =
      Math.abs(angle - snapped) < 0.045 &&
      Math.round(angle / step) % 2 === 0;
    if (isRegular || isNear) {
      bx = ax + Math.cos(snapped) * length;
      by = ay + Math.sin(snapped) * length;
    }
  } else if (isRegular) {
    const side = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    bx = ax + side * Math.sign(bx - ax || 1);
    by = ay + side * Math.sign(by - ay || 1);
  }
  let points: number[];
  switch (kind) {
    case "line":
      points = [ax, ay, bx, by];
      break;
    case "arrow": {
      const turn = Math.atan2(by - ay, bx - ax);
      const head = Math.min(Math.max(length * 0.22, 10), 34);
      const barb = (side: number): Point => [
        bx - Math.cos(turn + side * 0.5) * head,
        by - Math.sin(turn + side * 0.5) * head,
      ];
      points = sharp([[ax, ay], [bx, by], barb(1), [bx, by], barb(-1)]);
      break;
    }
    case "rectangle":
      points = sharp([[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]]);
      break;
    case "triangle":
      points = sharp([
        [(ax + bx) / 2, ay],
        [bx, by],
        [ax, by],
        [(ax + bx) / 2, ay],
      ]);
      break;
    case "ellipse": {
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      points = [];
      for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
        points.push(
          cx + (Math.cos(a) * Math.abs(bx - ax)) / 2,
          cy + (Math.sin(a) * Math.abs(by - ay)) / 2
        );
      }
      break;
    }
  }
  return points.map((v, i) => v / (i % 2 ? pageHeight : pageWidth));
};
