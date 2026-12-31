import React from "react";
import "../../dialogs/annotationDialog/annotationDialog.css";
import "./annotateBar.css";
import toast from "react-hot-toast";
import {
  ConfigService,
  HighlightUtil,
  KookitConfig,
} from "../../../assets/lib/kookit-extra-browser.min";
import PhoneIcon, { PhoneIconName } from "../phoneIcons";
import { AnnotateBarProps, AnnotateBarState } from "./interface";
import ColorRow from "./colorRow";
import InkOptions from "./inkOptions";
import { MARKER_COLORS, PEN_COLORS } from "./colors";
import {
  ANNOTATE_HISTORY_EVENT,
  ANNOTATE_KEY_EVENT,
  AnnotateTool,
  ERASE_NOTE_EVENT,
  EraseNoteDetail,
  HistoryEntry,
  InsertTool,
  LASSO_EVENT,
  STYLUS_SEEN_EVENT,
  TextTool,
  canRedo,
  canUndo,
  deleteSelection,
  duplicateSelection,
  handleAnnotateKey,
  isInkTool,
  isInsertTool,
  isTextTool,
  pushHistory,
  recolorSelection,
  redo,
  setAnnotateTool,
  setEraserStyle,
  setInkStyle,
  shownInk,
  syncNativeInk,
  undo,
} from "../../../utils/reader/markMode";
import {
  EraserKind,
  InkTool,
  SIZE_RANGE,
  addMixedColor,
  getEraser,
  getInkStyle,
  getMixedColors,
  getShapeKind,
  setShapeKind,
} from "../../../utils/reader/inkTools";
import type { ShapeKind } from "../../../utils/reader/inkShapes";
import { isNotebookText } from "../../../utils/file/notebookPaper";
import { isReadingRawPDF } from "../../../utils/common";
import DatabaseService from "../../../utils/storage/databaseService";

// Annotation toolbar, in the style of notes apps: the tools on top, and
// under them the tool in hand's sizes, colours or kinds, with the rest of
// its settings one tap away. Pens, highlighter and shapes draw on PDF
// pages; the text highlighter and line tools mark text (snapped to whole
// words); the eraser rubs out both. The tools act on the page through
// utils/reader/markMode.

const INSERT_TOOLS: { value: InsertTool; label: string }[] = [
  { value: "text", label: "Text box" },
  { value: "sticky", label: "Sticky note" },
];
const ERASER_KINDS: { value: EraserKind; label: string }[] = [
  { value: "stroke", label: "Whole strokes" },
  { value: "pixel", label: "Precise" },
];
const SIZE_LABELS = ["Thin", "Medium", "Thick"];
const SHAPES: { value: ShapeKind; icon: PhoneIconName; label: string }[] = [
  { value: "line", icon: "line", label: "Line" },
  { value: "arrow", icon: "arrow", label: "Arrow" },
  { value: "rectangle", icon: "rectangle", label: "Rectangle" },
  { value: "ellipse", icon: "ellipse", label: "Ellipse" },
  { value: "triangle", icon: "triangle", label: "Triangle" },
];
// How many colours the strip has room for
const QUICK_COLORS = 5;
const quickColors = (tool: InkTool) => {
  const presets = tool === "pen" ? PEN_COLORS : MARKER_COLORS;
  const current = getInkStyle(tool).color;
  const colors = Array.from(
    new Set([...getMixedColors(tool).slice(0, 1), ...presets])
  ).slice(0, QUICK_COLORS);
  if (!colors.includes(current)) colors[QUICK_COLORS - 1] = current;
  return colors;
};
// A dot for each size, bigger for wider lines
const dotSize = (tool: InkTool, width: number) => {
  const [min, max] = SIZE_RANGE[tool];
  const part = Math.max(0, Math.min(1, (width - min) / (max - min)));
  return Math.round(4 + Math.sqrt(part) * 14);
};
const HINTS: Partial<Record<AnnotateTool, string>> = {
  pen: "Draw on the page (hold at the end for a shape)",
  marker: "Draw on the page (hold at the end for a shape)",
  shape: "Drag to draw the shape",
  text: "Tap the page to add a text box",
  sticky: "Tap the page to add a sticky note",
  eraser: "Rub over ink or highlights to erase them",
};
const LINE_STYLES: { value: TextTool; icon: PhoneIconName; label: string }[] = [
  { value: "underline", icon: "underline", label: "Underline" },
  { value: "strikethrough", icon: "strikethrough", label: "Strikethrough" },
  { value: "wavy", icon: "wavy", label: "Wavy underline" },
];
const isLineTool = (tool: AnnotateTool) =>
  tool === "underline" || tool === "strikethrough" || tool === "wavy";

const highlightUtil = new HighlightUtil(ConfigService);
const presetColors = (styleType: string): string[] =>
  (KookitConfig.HighlightPresetColors[styleType] || []).slice(0, 4);

class AnnotateBar extends React.Component<AnnotateBarProps, AnnotateBarState> {
  // The line tool remembers its last style (underline, strikethrough, wavy)
  lineTool: TextTool = "underline";
  // The insert tool: text boxes or sticky notes
  insertTool: InsertTool = "text";
  constructor(props: AnnotateBarProps) {
    super(props);
    const { styleType, color } = props.highlight;
    this.state = {
      tool: this.firstTool(),
      isOptionsOpen: false,
      canUndo: canUndo(),
      canRedo: canRedo(),
      textColors: { [styleType]: color },
      hint: "",
      lassoCount: 0,
    };
  }
  componentDidMount() {
    window.addEventListener(ANNOTATE_HISTORY_EVENT, this.handleHistory);
    window.addEventListener(ERASE_NOTE_EVENT, this.handleEraseNote);
    window.addEventListener(STYLUS_SEEN_EVENT, this.handleStylusSeen);
    window.addEventListener(LASSO_EVENT, this.handleLasso);
    // Before the reader's own shortcuts
    window.addEventListener("keydown", handleAnnotateKey, true);
    window.addEventListener(ANNOTATE_KEY_EVENT, this.handleKey);
    this.selectTool(this.state.tool, true);
  }
  componentDidUpdate() {
    // The native ink layer lets touches on the bar through to it
    syncNativeInk();
  }
  handleStylusSeen = () => {
    toast(
      this.props.t("Pen detected: draw with the pen, scroll with a finger")
    );
    this.forceUpdate();
  };
  componentWillUnmount() {
    window.removeEventListener(ANNOTATE_HISTORY_EVENT, this.handleHistory);
    window.removeEventListener(ERASE_NOTE_EVENT, this.handleEraseNote);
    window.removeEventListener(STYLUS_SEEN_EVENT, this.handleStylusSeen);
    window.removeEventListener(LASSO_EVENT, this.handleLasso);
    window.removeEventListener("keydown", handleAnnotateKey, true);
    window.removeEventListener(ANNOTATE_KEY_EVENT, this.handleKey);
    setAnnotateTool(null);
  }
  // Notebooks have no text to mark
  isNotebook = () => isNotebookText(this.props.currentBook.description);
  // Ready to write in notebooks and scans, to mark text in other books
  firstTool = (): AnnotateTool =>
    this.isPDF() &&
    (this.isNotebook() ||
      (this.props.currentBook.description || "").includes("scanned"))
      ? "pen"
      : "background";
  handleKey = (event: Event) =>
    this.applyHistory(
      (event as CustomEvent<string>).detail === "redo" ? redo() : undo()
    );
  isPDF = () => isReadingRawPDF(this.props.currentBook);
  // Something was drawn or undone: the settings get out of the way
  handleHistory = () =>
    this.setState({
      canUndo: canUndo(),
      canRedo: canRedo(),
      isOptionsOpen: false,
    });

  textColor = (styleType: string) => {
    const colors = presetColors(styleType);
    const saved = this.state.textColors[styleType];
    return saved && colors.includes(saved) ? saved : colors[0];
  };
  selectTool = (tool: AnnotateTool, isFirst = false) => {
    if (!isFirst && tool === this.state.tool) {
      // A second tap on the tool opens its options, as in notes apps
      this.toggleOptions();
      return;
    }
    if (isLineTool(tool)) this.lineTool = tool as TextTool;
    if (isInsertTool(tool)) this.insertTool = tool;
    setAnnotateTool(tool, this.props.currentBook.key);
    if (isTextTool(tool)) this.applyTextStyle(tool, this.textColor(tool));
    const hint = isTextTool(tool)
      ? "Drag over text to mark it"
      : HINTS[tool] || "";
    this.setState({ tool, isOptionsOpen: false, hint });
  };
  applyTextStyle = (styleType: string, color: string) => {
    const value = { styleType, color };
    this.props.handleHighlight(value);
    highlightUtil.saveNoteHighlightValue(value);
    this.setState({
      textColors: { ...this.state.textColors, [styleType]: color },
    });
  };
  hasOptions = () =>
    ["pen", "marker", "shape", "eraser"].includes(this.state.tool);
  toggleOptions = () => {
    if (this.hasOptions()) {
      this.setState({ isOptionsOpen: !this.state.isOptionsOpen });
    }
  };
  refresh = () => this.forceUpdate();

  /* highlights: erase, undo, redo */
  onNoteClick = (event: Event) => {
    this.props.handleNoteKey((event.target as any).dataset.key);
    this.props.handleMenuMode("note");
    this.props.handleOpenMenu(true);
  };
  removeNote = async (note: any) => {
    this.props.htmlBook?.rendition?.removeOneNote(note.key, note.chapterIndex);
    await DatabaseService.deleteRecord(note.key, "notes");
    this.props.handleFetchNotes();
  };
  restoreNote = async (note: any) => {
    await DatabaseService.saveRecord(note, "notes");
    await this.props.htmlBook?.rendition?.createOneNote(note, this.onNoteClick);
    this.props.handleFetchNotes();
  };
  handleEraseNote = async (event: Event) => {
    const { key, group } = (event as CustomEvent<EraseNoteDetail>).detail;
    const note = await DatabaseService.getRecord(key, "notes");
    if (!note) return;
    await this.removeNote(note);
    pushHistory({ kind: "note", note, added: false, group });
  };
  applyHistory = async (entries: HistoryEntry[]) => {
    try {
      for (const entry of entries) {
        if (entry.kind !== "note") continue;
        if (entry.added) await this.restoreNote(entry.note);
        else await this.removeNote(entry.note);
      }
    } catch (error) {
      console.error(error);
      toast.error(this.props.t("Couldn't undo that"));
    }
  };

  handleLasso = (event: Event) =>
    this.setState({
      lassoCount: (event as CustomEvent<{ count: number }>).detail.count,
    });
  renderChoices = <T extends string>(
    items: { value: T; label: string; icon?: PhoneIconName }[],
    current: T,
    onPick: (value: T) => void
  ) => (
    <div
      className={items[0].icon ? "annotate-icons" : "annotate-bar-kinds"}
      role="radiogroup"
    >
      {items.map((item) => (
        <button
          type="button"
          key={item.value}
          role="radio"
          aria-checked={current === item.value}
          aria-label={this.props.t(item.label)}
          title={item.icon ? this.props.t(item.label) : undefined}
          className={current === item.value ? "is-active" : ""}
          onClick={() => onPick(item.value)}
        >
          {item.icon ? (
            <PhoneIcon name={item.icon} size={20} />
          ) : (
            this.props.t(item.label)
          )}
        </button>
      ))}
    </div>
  );
  renderSizes = (
    dots: number[],
    current: number,
    onPick: (index: number) => void,
    color?: string
  ) => (
    <div
      className="annotate-sizes"
      role="radiogroup"
      aria-label={this.props.t("Thickness")}
    >
      {dots.map((dot, index) => (
        <button
          type="button"
          key={index}
          role="radio"
          aria-checked={index === current}
          aria-label={this.props.t(SIZE_LABELS[index])}
          className={index === current ? "is-active" : ""}
          onClick={() => onPick(index)}
        >
          <span
            className={color ? "" : "is-hollow"}
            style={{ width: dot, height: dot, background: color }}
          />
        </button>
      ))}
    </div>
  );
  // The tool in hand's sizes, colours or kinds
  renderQuick = () => {
    const { tool, lassoCount } = this.state;
    const t = this.props.t;
    if (isInkTool(tool)) {
      const style = getInkStyle(tool);
      const pick = (color: string) => {
        setInkStyle(tool, { color });
        this.refresh();
      };
      return (
        <>
          {this.renderSizes(
            style.sizes.map((width) => dotSize(tool, width)),
            style.size,
            (size) => {
              setInkStyle(tool, { size });
              this.refresh();
            },
            shownInk(tool, style.color)
          )}
          <span className="annotation-phone-divider" />
          <ColorRow
            colors={quickColors(tool)}
            current={style.color}
            label={t("Colour")}
            onPick={pick}
            show={(color) => shownInk(tool, color)}
            mixLabel={t("Custom colour")}
            onMix={(color) => {
              addMixedColor(tool, color);
              pick(color);
            }}
          />
        </>
      );
    }
    if (tool === "shape") {
      return this.renderChoices(SHAPES, getShapeKind(), (kind) => {
        setShapeKind(kind);
        this.refresh();
      });
    }
    if (tool === "eraser") {
      const { kind, size } = getEraser();
      return (
        <>
          {this.renderSizes([8, 13, 20], size, (next) => {
            setEraserStyle({ size: next });
            this.refresh();
          })}
          {this.isPDF() && (
            <>
              <span className="annotation-phone-divider" />
              {this.renderChoices(ERASER_KINDS, kind, (next) => {
                setEraserStyle({ kind: next });
                this.refresh();
              })}
            </>
          )}
        </>
      );
    }
    if (tool === "lasso") {
      if (!lassoCount) {
        return (
          <span className="annotate-quick-text">
            {t("Draw a loop around ink, or tap it")}
          </span>
        );
      }
      return (
        <>
          <ColorRow
            colors={PEN_COLORS.slice(0, QUICK_COLORS)}
            label={t("Colour")}
            onPick={recolorSelection}
            show={(color) => shownInk("pen", color)}
            mixLabel={t("Custom colour")}
            onMix={recolorSelection}
          />
          <span className="annotation-phone-divider" />
          <button
            type="button"
            className="annotation-phone-tool"
            aria-label={t("Duplicate")}
            title={t("Duplicate")}
            onClick={duplicateSelection}
          >
            <PhoneIcon name="copy" size={20} />
          </button>
          <button
            type="button"
            className="annotation-phone-tool is-danger"
            aria-label={t("Delete")}
            title={t("Delete")}
            onClick={deleteSelection}
          >
            <PhoneIcon name="trash" size={20} />
          </button>
        </>
      );
    }
    if (isInsertTool(tool)) {
      return this.renderChoices(INSERT_TOOLS, tool, (next) =>
        this.selectTool(next)
      );
    }
    return (
      <>
        {isLineTool(tool) && (
          <>
            {this.renderChoices(LINE_STYLES, tool as TextTool, (next) =>
              this.selectTool(next)
            )}
            <span className="annotation-phone-divider" />
          </>
        )}
        <ColorRow
          colors={presetColors(tool)}
          current={this.textColor(tool)}
          label={t("Colour")}
          onPick={(color) => this.applyTextStyle(tool, color)}
        />
      </>
    );
  };

  render() {
    const { tool, isOptionsOpen } = this.state;
    const t = this.props.t;
    const isPDF = this.isPDF();
    const hasText = !(isPDF && this.isNotebook());
    const lineStyle =
      LINE_STYLES.find((style) => style.value === this.lineTool) ||
      LINE_STYLES[0];
    const tools: { key: AnnotateTool; icon: PhoneIconName; label: string }[] =
      [];
    if (isPDF) {
      tools.push(
        { key: "pen", icon: "pen", label: "Pen" },
        { key: "marker", icon: "marker", label: "Marker" }
      );
    }
    if (hasText) {
      tools.push(
        { key: "background", icon: "highlighter", label: "Highlighter" },
        { key: this.lineTool, icon: lineStyle.icon, label: lineStyle.label }
      );
    }
    tools.push({ key: "eraser", icon: "eraser", label: "Eraser" });
    if (isPDF) {
      const isSticky = this.insertTool === "sticky";
      tools.push(
        { key: "shape", icon: "shape", label: "Shapes" },
        {
          key: this.insertTool,
          icon: isSticky ? "note" : "text",
          label: isSticky ? "Sticky note" : "Text box",
        },
        { key: "lasso", icon: "lasso", label: "Lasso" }
      );
    }
    const swatchOf = (key: AnnotateTool) =>
      key === "background"
        ? this.textColor("background")
        : isInkTool(key)
          ? shownInk(key, getInkStyle(key).color)
          : "";
    return (
      <div className="annotation-phone annotate-bar">
        <div className="annotation-phone-bar" role="toolbar">
          {tools.map((item) => {
            const isActive =
              item.key === tool || (isLineTool(item.key) && isLineTool(tool));
            return (
              <button
                type="button"
                key={item.label}
                className={
                  "annotation-phone-tool" + (isActive ? " is-active" : "")
                }
                aria-label={t(item.label)}
                aria-pressed={isActive}
                title={t(item.label)}
                onClick={() => this.selectTool(item.key)}
              >
                <PhoneIcon name={item.icon} />
                {swatchOf(item.key) && (
                  <span
                    className="annotate-bar-swatch"
                    style={{ background: swatchOf(item.key) }}
                  />
                )}
              </button>
            );
          })}
          <span className="annotation-phone-divider" />
          <button
            type="button"
            className="annotation-phone-tool"
            aria-label={t("Undo")}
            disabled={!this.state.canUndo}
            onClick={() => this.applyHistory(undo())}
          >
            <PhoneIcon name="undo" />
          </button>
          <button
            type="button"
            className="annotation-phone-tool"
            aria-label={t("Redo")}
            disabled={!this.state.canRedo}
            onClick={() => this.applyHistory(redo())}
          >
            <PhoneIcon name="redo" />
          </button>
          <button
            type="button"
            className="annotation-phone-tool annotation-phone-done"
            aria-label={t("Done")}
            onClick={this.props.onDone}
          >
            <PhoneIcon name="check" />
          </button>
        </div>
        <div className="annotation-phone-bar annotate-quick" key={tool}>
          {this.renderQuick()}
          {this.hasOptions() && (
            <button
              type="button"
              className={
                "annotation-phone-tool annotate-more" +
                (isOptionsOpen ? " is-active" : "")
              }
              aria-label={t("More options")}
              title={t("More options")}
              aria-expanded={isOptionsOpen}
              onClick={this.toggleOptions}
            >
              <PhoneIcon name="sliders" size={20} />
            </button>
          )}
        </div>
        {isOptionsOpen && this.hasOptions() && (
          <InkOptions tool={tool} t={t} onChange={this.refresh} />
        )}
        {!isOptionsOpen && this.state.hint && (
          <div className="annotation-phone-hint" key={this.state.hint}>
            {t(this.state.hint)}
          </div>
        )}
      </div>
    );
  }
}

export default AnnotateBar;
