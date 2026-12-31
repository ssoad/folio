import React from "react";
import "./paperPicker.css";
import PaperPreview from "../paperPreview";
import {
  NOTEBOOK_PAPERS,
  PAPER_COLORS,
  PaperStyle,
  hasSpacing,
} from "../../utils/file/notebookPaper";

// A notebook page's paper and its colour
const PaperPicker: React.FC<{
  style: PaperStyle;
  onChange: (change: Partial<PaperStyle>) => void;
  t: (key: string) => string;
}> = ({ style, onChange, t }) => (
  <>
    <div className="notebook-field">
      <span className="notebook-label">{t("Paper")}</span>
      <div
        className="notebook-papers-grid"
        role="radiogroup"
        aria-label={t("Paper")}
      >
        {NOTEBOOK_PAPERS.map((item) => (
          <button
            type="button"
            key={item.value}
            role="radio"
            aria-checked={style.paper === item.value}
            className={
              "notebook-paper-option" +
              (style.paper === item.value ? " is-active" : "")
            }
            onClick={() => onChange({ paper: item.value })}
          >
            <PaperPreview
              style={{ ...style, paper: item.value }}
              width={62}
              part={hasSpacing(item.value) ? 0.62 : 1}
            />
            <span>{t(item.label)}</span>
          </button>
        ))}
      </div>
    </div>
    <div className="notebook-field">
      <span className="notebook-label">{t("Paper colour")}</span>
      <div
        className="notebook-colors"
        role="radiogroup"
        aria-label={t("Paper colour")}
      >
        {PAPER_COLORS.map((item) => (
          <button
            type="button"
            key={item.value}
            role="radio"
            aria-checked={style.color === item.value}
            aria-label={t(item.label)}
            title={t(item.label)}
            className={style.color === item.value ? "is-active" : ""}
            style={{ background: item.hex }}
            onClick={() => onChange({ color: item.value })}
          />
        ))}
      </div>
    </div>
  </>
);

export default PaperPicker;
