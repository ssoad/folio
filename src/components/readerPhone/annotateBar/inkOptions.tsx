import React from "react";
import { InkOptionsProps } from "./interface";
import ColorRow from "./colorRow";
import InkSample from "./inkSample";
import PhoneIcon from "../phoneIcons";
import { MARKER_COLORS, PEN_COLORS } from "./colors";
import type { LineDash, PenKind } from "../../../utils/reader/inkStore";
import {
  InkTool,
  SIZE_RANGE,
  addMixedColor,
  getEraser,
  getInkStyle,
  getMixedColors,
  widthOf,
} from "../../../utils/reader/inkTools";
import {
  clearPageInk,
  getDrawWithFinger,
  hasNativeInk,
  setDrawWithFinger,
  setEraserStyle,
  setInkStyle,
  setInkWidth,
  shownInk,
} from "../../../utils/reader/markMode";

const PEN_KINDS: { value: PenKind; label: string }[] = [
  { value: "fountain", label: "Fountain" },
  { value: "ball", label: "Ballpoint" },
  { value: "felt", label: "Felt tip" },
  { value: "pencil", label: "Pencil" },
];
const LINES: { value: LineDash | undefined; label: string }[] = [
  { value: undefined, label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "dotted", label: "Dotted" },
];
const TIPS = [
  { value: false, label: "Flat tip" },
  { value: true, label: "Round tip" },
];

const Switch: React.FC<{
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}> = ({ label, isOn, onChange }) => (
  <label className="annotate-bar-switch">
    <span>{label}</span>
    <input
      type="checkbox"
      role="switch"
      checked={isOn}
      onChange={(event) => onChange(event.target.checked)}
    />
  </label>
);

// Everything about the tool in hand: kind of pen, line, thickness, colours
const InkOptions: React.FC<InkOptionsProps> = ({ tool, t, onChange }) => {
  if (tool === "eraser") {
    return (
      <div className="annotation-phone-options" role="dialog">
        <Switch
          label={t("Highlighter only")}
          isOn={getEraser().isMarkerOnly}
          onChange={(isMarkerOnly) => {
            setEraserStyle({ isMarkerOnly });
            onChange();
          }}
        />
        <button
          type="button"
          className="annotate-bar-delete"
          onClick={() => {
            clearPageInk();
            onChange();
          }}
        >
          <PhoneIcon name="trash" size={18} />
          {t("Clear page")}
        </button>
      </div>
    );
  }
  // Shapes are drawn with the pen's colour, line and thickness
  const inkTool: InkTool = tool === "marker" ? "marker" : "pen";
  const style = getInkStyle(inkTool);
  const width = widthOf(inkTool);
  const [min, max] = SIZE_RANGE[inkTool];
  const change = (next: Partial<typeof style>) => {
    setInkStyle(inkTool, next);
    onChange();
  };
  const ink = {
    tool: inkTool,
    color: style.color,
    width,
    dash: style.dash,
    isRound: style.isRound,
  };
  const presets = inkTool === "pen" ? PEN_COLORS : MARKER_COLORS;
  return (
    <div className="annotation-phone-options annotate-options" role="dialog">
      {tool === "pen" && (
        <div
          className="annotate-pens"
          role="radiogroup"
          aria-label={t("Pen")}
        >
          {PEN_KINDS.map((kind) => {
            const isActive = (style.kind || "fountain") === kind.value;
            return (
              <button
                type="button"
                key={kind.value}
                role="radio"
                aria-checked={isActive}
                className={isActive ? "is-active" : ""}
                onClick={() => change({ kind: kind.value })}
              >
                <InkSample
                  ink={{ ...ink, dash: undefined, kind: kind.value }}
                  width={68}
                  height={36}
                />
                <span>{t(kind.label)}</span>
              </button>
            );
          })}
        </div>
      )}
      {inkTool === "pen" ? (
        <div
          className="annotate-bar-kinds"
          role="radiogroup"
          aria-label={t("Line")}
        >
          {LINES.map((line) => (
            <button
              type="button"
              key={line.label}
              role="radio"
              aria-checked={style.dash === line.value}
              className={style.dash === line.value ? "is-active" : ""}
              onClick={() => change({ dash: line.value })}
            >
              {t(line.label)}
            </button>
          ))}
        </div>
      ) : (
        <>
          <InkSample ink={ink} width={248} height={52} />
          <div
            className="annotate-bar-kinds"
            role="radiogroup"
            aria-label={t("Tip")}
          >
            {TIPS.map((tip) => (
              <button
                type="button"
                key={tip.label}
                role="radio"
                aria-checked={!!style.isRound === tip.value}
                className={!!style.isRound === tip.value ? "is-active" : ""}
                onClick={() => change({ isRound: tip.value })}
              >
                {t(tip.label)}
              </button>
            ))}
          </div>
        </>
      )}
      <label className="annotate-slider">
        <span>{t("Thickness")}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={(max - min) / 100}
          value={width}
          onChange={(event) => {
            setInkWidth(inkTool, parseFloat(event.target.value));
            onChange();
          }}
        />
      </label>
      <ColorRow
        className="annotate-bar-wrap"
        colors={Array.from(new Set([...presets, ...getMixedColors(inkTool)]))}
        current={style.color}
        label={t("Colour")}
        onPick={(color) => change({ color })}
        show={(color) => shownInk(inkTool, color)}
        mixLabel={t("Custom colour")}
        onMix={(color) => {
          if (!presets.includes(color)) addMixedColor(inkTool, color);
          onChange();
        }}
      />
      {inkTool === "marker" && (
        <Switch
          label={t("Straight lines")}
          isOn={!!style.isStraight}
          onChange={(isStraight) => change({ isStraight })}
        />
      )}
      {hasNativeInk() && (
        <Switch
          label={t("Draw with finger")}
          isOn={getDrawWithFinger()}
          onChange={(isOn) => {
            setDrawWithFinger(isOn);
            onChange();
          }}
        />
      )}
    </div>
  );
};

export default InkOptions;
