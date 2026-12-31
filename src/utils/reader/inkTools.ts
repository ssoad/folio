// The writing tools' settings: each tool's colour, three sizes, tip and
// line, and the colours you've mixed. Kept between sessions.

import { ConfigService } from "../../assets/lib/kookit-extra-browser.min";
import type { LineDash, PenKind } from "./inkStore";
import type { ShapeKind } from "./inkShapes";

export type InkTool = "pen" | "marker";
// The stroke eraser removes whole strokes; the pixel eraser only the part
// it passes over
export type EraserKind = "stroke" | "pixel";

export interface InkStyle {
  color: string;
  // Three sizes to switch between, fractions of the page's width
  sizes: number[];
  size: number;
  // Pens
  kind?: PenKind;
  dash?: LineDash;
  // Highlighter
  isRound?: boolean;
  isStraight?: boolean;
}
export interface EraserStyle {
  kind: EraserKind;
  // 0..2 (ERASER_RADII)
  size: number;
  isMarkerOnly: boolean;
}
interface InkTools {
  pen: InkStyle;
  marker: InkStyle;
  eraser: EraserStyle;
  shape: ShapeKind;
  // Colours picked from the colour wheel, newest first
  mixed: Record<InkTool, string[]>;
}

export const SIZE_RANGE: Record<InkTool, [number, number]> = {
  pen: [0.0012, 0.016],
  marker: [0.008, 0.06],
};
// In CSS pixels
export const ERASER_RADII = [7, 14, 28];
const MIXED_KEPT = 5;

const defaults = (): InkTools => ({
  pen: {
    color: "#1f2937",
    sizes: [0.0025, 0.004, 0.007],
    size: 1,
    kind: "fountain",
  },
  marker: { color: "#facc15", sizes: [0.014, 0.022, 0.034], size: 1 },
  eraser: { kind: "stroke", size: 1, isMarkerOnly: false },
  shape: "rectangle",
  mixed: { pen: [], marker: [] },
});

const CONFIG = "folioInkTools";
const load = (): InkTools => {
  const base = defaults();
  try {
    const saved = JSON.parse(ConfigService.getReaderConfig(CONFIG) || "{}");
    const style = (tool: InkTool) => {
      const next = { ...base[tool], ...saved[tool] };
      const isUsable =
        Array.isArray(next.sizes) &&
        next.sizes.length === 3 &&
        next.sizes.every((v: unknown) => typeof v === "number" && v > 0) &&
        next.sizes[next.size] !== undefined;
      return isUsable ? next : base[tool];
    };
    return {
      pen: style("pen"),
      marker: style("marker"),
      eraser: { ...base.eraser, ...saved.eraser },
      shape: saved.shape || base.shape,
      mixed: { ...base.mixed, ...saved.mixed },
    };
  } catch {
    return base;
  }
};

let tools = load();
const change = (next: Partial<InkTools>) => {
  tools = { ...tools, ...next };
  ConfigService.setReaderConfig(CONFIG, JSON.stringify(tools));
};

export const getInkStyle = (tool: InkTool) => tools[tool];
export const widthOf = (tool: InkTool) =>
  tools[tool].sizes[tools[tool].size];
export const changeInkStyle = (tool: InkTool, style: Partial<InkStyle>) =>
  change({ [tool]: { ...tools[tool], ...style } });
/** Makes the size in use this wide */
export const changeInkSize = (tool: InkTool, width: number) => {
  const { sizes, size } = tools[tool];
  changeInkStyle(tool, {
    sizes: sizes.map((value, i) => (i === size ? width : value)),
  });
};

export const getEraser = () => tools.eraser;
export const setEraser = (style: Partial<EraserStyle>) =>
  change({ eraser: { ...tools.eraser, ...style } });

export const getShapeKind = () => tools.shape;
export const setShapeKind = (shape: ShapeKind) => change({ shape });

export const getMixedColors = (tool: InkTool) => tools.mixed[tool];
export const addMixedColor = (tool: InkTool, color: string) =>
  change({
    mixed: {
      ...tools.mixed,
      [tool]: [color, ...tools.mixed[tool].filter((c) => c !== color)].slice(
        0,
        MIXED_KEPT
      ),
    },
  });
