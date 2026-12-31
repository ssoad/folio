// The papers a notebook can have. Each is described once, as marks (lines,
// dots, boxes) on a page measured in points from the top left, and drawn
// from that both into the PDF (utils/file/notebook) and on screen (the new
// notebook dialog, the page finder), so the preview is what you get.

export type NotebookPaper =
  | "blank"
  | "ruled"
  | "grid"
  | "dots"
  | "cornell"
  | "checklist"
  | "planner"
  | "music";
export type PaperColor = "white" | "ivory" | "sage" | "sky" | "rose";
export type LineSpacing = "narrow" | "medium" | "wide";

export interface PaperStyle {
  paper: NotebookPaper;
  color: PaperColor;
  spacing: LineSpacing;
}

export const NOTEBOOK_PAPERS: { value: NotebookPaper; label: string }[] = [
  { value: "ruled", label: "Ruled" },
  { value: "blank", label: "Blank" },
  { value: "dots", label: "Dotted" },
  { value: "grid", label: "Squared" },
  { value: "cornell", label: "Cornell" },
  { value: "checklist", label: "Checklist" },
  { value: "planner", label: "Weekly planner" },
  { value: "music", label: "Music" },
];
export const PAPER_COLORS: { value: PaperColor; label: string; hex: string }[] =
  [
    { value: "white", label: "White", hex: "#ffffff" },
    { value: "ivory", label: "Ivory", hex: "#fbf6e8" },
    { value: "sage", label: "Sage", hex: "#edf4ea" },
    { value: "sky", label: "Sky", hex: "#ebf3fb" },
    { value: "rose", label: "Rose", hex: "#fbeef0" },
  ];
export const LINE_SPACINGS: { value: LineSpacing; label: string }[] = [
  { value: "narrow", label: "Narrow" },
  { value: "medium", label: "Medium" },
  { value: "wide", label: "Wide" },
];
// Papers whose lines the spacing changes
export const hasSpacing = (paper: NotebookPaper) =>
  paper !== "blank" && paper !== "planner" && paper !== "music";

export const DEFAULT_PAPER: PaperStyle = {
  paper: "ruled",
  color: "white",
  spacing: "medium",
};

// Notebooks say so, and which paper, in the PDF's subject. The library
// keeps the subject in the book's description, which syncs, so a notebook
// is known as one on every device.
export const NOTEBOOK_SUBJECT = "folio-notebook:";

export const paperToText = (style: PaperStyle) =>
  [style.paper, style.color, style.spacing].join("/");
// Also reads the first notebooks' form, the paper alone
export const paperFromText = (text: string): PaperStyle => {
  const [paper, color, spacing] = text.trim().split("/");
  const known = <T extends string>(
    list: { value: T }[],
    value: string | undefined,
    fallback: T
  ) => list.find((item) => item.value === value)?.value || fallback;
  return {
    paper: known(NOTEBOOK_PAPERS, paper, "blank"),
    color: known(PAPER_COLORS, color, "white"),
    spacing: known(LINE_SPACINGS, spacing, "medium"),
  };
};
export const isNotebookText = (text?: string) =>
  !!text && text.startsWith(NOTEBOOK_SUBJECT);
export const paperOfSubject = (subject?: string): PaperStyle | null =>
  isNotebookText(subject)
    ? paperFromText(subject!.slice(NOTEBOOK_SUBJECT.length).split("\n")[0])
    : null;
export const paperHex = (color: PaperColor) =>
  PAPER_COLORS.find((item) => item.value === color)?.hex || "#ffffff";

export type PaperMark =
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width: number;
      color: string;
    }
  | { kind: "dot"; x: number; y: number; r: number; color: string }
  | {
      kind: "box";
      x: number;
      y: number;
      w: number;
      h: number;
      width: number;
      color: string;
    };

const LINE = "#c5cfec";
const STRONG = "#9facd6";
const MARGIN = "#f0a5a8";
const DOT = "#9ea8bd";
const ROW: Record<LineSpacing, number> = { narrow: 20, medium: 26, wide: 33 };
const CELL: Record<LineSpacing, number> = { narrow: 14, medium: 18, wide: 24 };

/** What's printed on a page of this size, in points from its top left */
export const paperMarks = (
  style: PaperStyle,
  width: number,
  height: number
): PaperMark[] => {
  const marks: PaperMark[] = [];
  const across = (y: number, x1 = 0, x2 = width, w = 0.6, color = LINE) =>
    marks.push({ kind: "line", x1, y1: y, x2, y2: y, width: w, color });
  const down = (x: number, y1 = 0, y2 = height, w = 0.6, color = LINE) =>
    marks.push({ kind: "line", x1: x, y1, x2: x, y2, width: w, color });
  const row = ROW[style.spacing];
  const cell = CELL[style.spacing];
  switch (style.paper) {
    case "ruled":
      for (let y = 96; y < height - 40; y += row) across(y);
      down(72, 0, height, 0.8, MARGIN);
      break;
    case "grid":
      for (let x = cell; x < width; x += cell) down(x, 0, height, 0.4);
      for (let y = cell; y < height; y += cell) across(y, 0, width, 0.4);
      break;
    case "dots":
      for (let x = cell; x < width; x += cell) {
        for (let y = cell; y < height; y += cell) {
          marks.push({ kind: "dot", x, y, r: 0.75, color: DOT });
        }
      }
      break;
    case "cornell": {
      // Cues on the left, notes on the right, a summary along the bottom
      const cue = Math.round(width * 0.29);
      const summary = Math.round(height * 0.8);
      const top = 84;
      for (let y = top + row; y < summary - row * 0.4; y += row) {
        across(y, cue, width);
      }
      for (let y = summary + row; y < height - 24; y += row) across(y);
      across(top, 0, width, 1, STRONG);
      across(summary, 0, width, 1, STRONG);
      down(cue, top, summary, 1, MARGIN);
      break;
    }
    case "checklist": {
      const size = Math.min(13, row * 0.52);
      const step = row * 1.12;
      for (let y = 104; y < height - 40; y += step) {
        marks.push({
          kind: "box",
          x: 46,
          y: y - size - 3,
          w: size,
          h: size,
          width: 0.9,
          color: STRONG,
        });
        across(y, 46 + size + 14, width - 46);
      }
      across(72, 46, width - 46, 1, STRONG);
      break;
    }
    case "planner": {
      // Seven days and a box for notes, two to a row
      const margin = 36;
      const top = 84;
      const gap = 14;
      const columns = width > height ? 4 : 2;
      const rows = 8 / columns;
      const w = (width - margin * 2 - gap * (columns - 1)) / columns;
      const h = (height - top - margin - gap * (rows - 1)) / rows;
      across(62, margin, width - margin, 1, STRONG);
      for (let i = 0; i < 8; i++) {
        const x = margin + (i % columns) * (w + gap);
        const y = top + Math.floor(i / columns) * (h + gap);
        marks.push({ kind: "box", x, y, w, h, width: 0.8, color: STRONG });
        across(y + 24, x, x + w, 0.6);
        for (let ly = y + 24 + 24; ly < y + h - 8; ly += 24) {
          across(ly, x + 10, x + w - 10, 0.4);
        }
      }
      break;
    }
    case "music": {
      const gap = 7;
      const stave = gap * 4;
      for (let y = 84; y + stave < height - 48; y += stave + 46) {
        for (let i = 0; i < 5; i++) across(y + i * gap, 44, width - 44, 0.6, STRONG);
        down(44, y, y + stave, 0.8, STRONG);
        down(width - 44, y, y + stave, 0.8, STRONG);
      }
      break;
    }
  }
  return marks;
};

/** Paints a page on a canvas that shows it at this scale */
export const paintPaper = (
  ctx: CanvasRenderingContext2D,
  style: PaperStyle,
  width: number,
  height: number,
  scale: number
) => {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = paperHex(style.color);
  ctx.fillRect(0, 0, width, height);
  // Small previews: lines stay visible instead of fading to nothing
  const least = 0.55 / scale;
  for (const mark of paperMarks(style, width, height)) {
    if (mark.kind === "dot") {
      ctx.fillStyle = mark.color;
      const r = Math.max(mark.r, least);
      ctx.fillRect(mark.x - r, mark.y - r, r * 2, r * 2);
      continue;
    }
    ctx.strokeStyle = mark.color;
    ctx.lineWidth = Math.max(mark.width, least);
    if (mark.kind === "box") {
      ctx.strokeRect(mark.x, mark.y, mark.w, mark.h);
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }
  ctx.restore();
};
