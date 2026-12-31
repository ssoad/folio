import React from "react";
import "./notebookDialog.css";
import toast from "react-hot-toast";
import { NotebookDialogProps, NotebookDialogState } from "./interface";
import PaperPreview from "../../paperPreview";
import PaperPicker from "../../paperPicker";
import {
  LINE_SPACINGS,
  PaperStyle,
  hasSpacing,
} from "../../../utils/file/notebookPaper";
import { NOTEBOOK_COVERS, coverImage } from "../../../utils/file/notebookCovers";
import {
  addNotebook,
  dateTitle,
  lastNotebookChoice,
  openNotebook,
} from "../../../utils/file/addNotebook";

// A new notebook: its name, cover and paper, with a preview that shows
// both as they're picked
class NotebookDialog extends React.Component<
  NotebookDialogProps,
  NotebookDialogState
> {
  constructor(props: NotebookDialogProps) {
    super(props);
    this.state = { title: "", isCreating: false, ...lastNotebookChoice() };
  }
  componentDidMount() {
    window.addEventListener("keydown", this.handleKey);
  }
  componentWillUnmount() {
    window.removeEventListener("keydown", this.handleKey);
  }
  handleKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.close();
  };
  close = () => {
    if (!this.state.isCreating) this.props.handleNotebookDialog(false);
  };
  setStyle = (change: Partial<PaperStyle>) =>
    this.setState({ style: { ...this.state.style, ...change } });
  create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (this.state.isCreating) return;
    this.setState({ isCreating: true });
    const { style, cover, isLandscape } = this.state;
    try {
      const title =
        this.state.title.trim() ||
        dateTitle(this.props.t("Notebook"));
      const book = await addNotebook(
        { title, style, cover, isLandscape },
        this.props.importBookFunc
      );
      this.props.handleFetchBooks();
      this.props.handleNotebookDialog(false);
      await openNotebook(book);
    } catch (error) {
      console.error(error);
      toast.error(this.props.t("Couldn't make the notebook"));
      this.setState({ isCreating: false });
    }
  };
  // One of a few choices, as a row of buttons
  renderSegments = <T extends string>(
    label: string,
    items: { value: T; label: string }[],
    current: T,
    pick: (value: T) => void
  ) => (
    <div className="notebook-field">
      <span className="notebook-label">{this.props.t(label)}</span>
      <div
        className="notebook-segments"
        role="radiogroup"
        aria-label={this.props.t(label)}
      >
        {items.map((item) => (
          <button
            type="button"
            key={item.value}
            role="radio"
            aria-checked={item.value === current}
            className={item.value === current ? "is-active" : ""}
            onClick={() => pick(item.value)}
          >
            {this.props.t(item.label)}
          </button>
        ))}
      </div>
    </div>
  );
  render() {
    const { title, style, cover, isLandscape, isCreating } = this.state;
    const t = this.props.t;
    return (
      <form
        className="notebook-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t("New notebook")}
        onSubmit={this.create}
      >
        <div className="notebook-stage" aria-hidden="true">
          <div
            className={
              "notebook-preview" + (isLandscape ? " is-landscape" : "")
            }
          >
            <PaperPreview
              style={style}
              width={isLandscape ? 236 : 178}
              isLandscape={isLandscape}
              className="notebook-preview-page"
            />
            {cover && (
              <span className="notebook-preview-cover">
                <img src={coverImage(cover)} alt="" />
              </span>
            )}
          </div>
        </div>
        <div className="notebook-form">
          <div className="notebook-scroll">
            <h2 className="notebook-heading">{t("New notebook")}</h2>
            <input
              className="notebook-title"
              type="text"
              value={title}
              maxLength={120}
              placeholder={t("Notebook name")}
              aria-label={t("Notebook name")}
              onChange={(event) => this.setState({ title: event.target.value })}
            />
            <div className="notebook-field">
              <span className="notebook-label">{t("Cover")}</span>
              <div
                className="notebook-covers"
                role="radiogroup"
                aria-label={t("Cover")}
              >
                {NOTEBOOK_COVERS.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    role="radio"
                    aria-checked={cover === item.id}
                    aria-label={t(item.label)}
                    title={t(item.label)}
                    className={
                      "notebook-cover" + (cover === item.id ? " is-active" : "")
                    }
                    onClick={() => this.setState({ cover: item.id })}
                  >
                    <img src={coverImage(item.id)} alt="" />
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={cover === ""}
                  className={
                    "notebook-cover is-none" + (cover === "" ? " is-active" : "")
                  }
                  onClick={() => this.setState({ cover: "" })}
                >
                  <span>{t("No cover")}</span>
                </button>
              </div>
            </div>
            <PaperPicker style={style} onChange={this.setStyle} t={t} />
            <div className="notebook-field-row">
              {hasSpacing(style.paper) &&
                this.renderSegments(
                  "Line spacing",
                  LINE_SPACINGS,
                  style.spacing,
                  (spacing) => this.setStyle({ spacing })
                )}
              {this.renderSegments(
                "Orientation",
                [
                  { value: "portrait", label: "Portrait" },
                  { value: "landscape", label: "Landscape" },
                ],
                isLandscape ? "landscape" : "portrait",
                (side) => this.setState({ isLandscape: side === "landscape" })
              )}
            </div>
          </div>
          <div className="notebook-actions">
            <button
              type="button"
              className="notebook-cancel"
              onClick={this.close}
              disabled={isCreating}
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              className="notebook-create"
              disabled={isCreating}
            >
              {t(isCreating ? "Creating…" : "Create notebook")}
            </button>
          </div>
        </div>
      </form>
    );
  }
}

export default NotebookDialog;
