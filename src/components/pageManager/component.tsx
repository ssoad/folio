import React from "react";
import "./pageManager.css";
import toast from "react-hot-toast";
import { ReactSortable } from "react-sortablejs";
import {
  PageItem,
  PageManagerProps,
  PageManagerState,
  PdfFile,
  PdfTask,
} from "./interface";
import PageThumb from "./pageThumb";
import PaperPicker from "../paperPicker";
import PhoneIcon from "../readerPhone/phoneIcons";
import Bookmark from "../../models/Bookmark";
import BookUtil from "../../utils/file/bookUtil";
import DatabaseService from "../../utils/storage/databaseService";
import { NATIVE_BACK_EVENT } from "../../utils/native";
import { refreshInk } from "../../utils/reader/markMode";
import { InkBook, Stroke, loadBookInk } from "../../utils/reader/inkStore";
import { vexComfirmAsync } from "../../utils/common";
import {
  DEFAULT_PAPER,
  LINE_SPACINGS,
  hasSpacing,
  isNotebookText,
  paperOfSubject,
} from "../../utils/file/notebookPaper";
import type { PageSlot } from "../../utils/file/pdfPages";

const THUMB_WIDTH = 170;
const NO_INK: Stroke[] = [];

// A PDF's pages side by side: go to one, and in a notebook add, copy, move
// and delete pages or give one another paper.
class PageManager extends React.Component<PageManagerProps, PageManagerState> {
  task: PdfTask | null = null;
  pdf: PdfFile | null = null;
  ink: InkBook = {};
  isChanged = false;
  isGone = false;
  currentCell = React.createRef<HTMLDivElement>();
  constructor(props: PageManagerProps) {
    super(props);
    this.state = {
      pages: [],
      version: 0,
      current: props.page,
      bookmarked: [],
      isLoading: true,
      isBusy: false,
      isFailed: false,
      menu: null,
      paperFor: null,
      paper: paperOfSubject(props.currentBook.description) || DEFAULT_PAPER,
    };
  }
  async componentDidMount() {
    window.addEventListener("keydown", this.handleKey);
    window.addEventListener(NATIVE_BACK_EVENT, this.handleBack, true);
    await this.load();
    this.currentCell.current?.scrollIntoView({ block: "center" });
  }
  componentWillUnmount() {
    this.isGone = true;
    window.removeEventListener("keydown", this.handleKey);
    window.removeEventListener(NATIVE_BACK_EVENT, this.handleBack, true);
    this.task?.destroy();
  }
  isNotebook = () => isNotebookText(this.props.currentBook.description);
  handleKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.stepBack();
  };
  // Android back closes what's open here before the reader sees it
  handleBack = (event: Event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    this.stepBack();
  };
  stepBack = () => {
    if (this.state.paperFor !== null) this.setState({ paperFor: null });
    else if (this.state.menu !== null) this.setState({ menu: null });
    else this.close();
  };
  close = (page = this.state.current) => {
    if (!this.state.isBusy) this.props.onClose(page, this.isChanged);
  };

  load = async () => {
    const book = this.props.currentBook;
    try {
      const data = await BookUtil.fetchBook(book.key, "pdf", true, book.path);
      if (!data || typeof data === "boolean") throw new Error("Book not found");
      const buffer =
        data instanceof ArrayBuffer
          ? data
          : await (data as File).arrayBuffer();
      const { pdfjsLib } = window as unknown as {
        pdfjsLib: {
          getDocument: (options: { data: Uint8Array }) => PdfTask;
        };
      };
      // pdf.js takes the data over: it gets a copy
      const task = pdfjsLib.getDocument({
        data: new Uint8Array(buffer.slice(0)),
      });
      const pdf = await task.promise;
      const bookmarks: Bookmark[] =
        (await DatabaseService.getRecordsByBookKey(book.key, "bookmarks")) ||
        [];
      if (this.isGone) {
        task.destroy();
        return;
      }
      const old = this.task;
      this.task = task;
      this.pdf = pdf;
      this.ink = loadBookInk(book.key);
      this.setState(
        {
          pages: Array.from({ length: pdf.numPages }, (_, id) => ({ id })),
          version: this.state.version + 1,
          current: Math.min(this.state.current, pdf.numPages - 1),
          bookmarked: bookmarks.map((bookmark) => {
            try {
              return parseInt(JSON.parse(bookmark.cfi).chapterDocIndex);
            } catch {
              return -1;
            }
          }),
          isLoading: false,
        },
        () => old?.destroy()
      );
    } catch (error) {
      console.error(error);
      if (!this.isGone) this.setState({ isLoading: false, isFailed: true });
    }
  };

  // Changes the file, then shows the pages as they are now
  apply = async (work: () => Promise<number>) => {
    if (this.state.isBusy) return;
    this.setState({ isBusy: true, menu: null, paperFor: null });
    try {
      const current = await work();
      this.isChanged = true;
      refreshInk();
      if (!this.isGone) this.setState({ current });
    } catch (error) {
      console.error(error);
      toast.error(this.props.t("Couldn't change the pages"));
    }
    await this.load();
    if (!this.isGone) this.setState({ isBusy: false });
  };
  change = (current: number, edit: (pages: PageSlot[]) => PageSlot[]) =>
    this.apply(async () => {
      const { changeNotebookPages } = await import("../../utils/file/pdfPages");
      await changeNotebookPages(this.props.currentBook, edit);
      return current;
    });
  addPage = (after: number) =>
    this.apply(async () => {
      const { addPdfPage } = await import("../../utils/file/pdfPages");
      return addPdfPage(this.props.currentBook, after);
    });
  duplicate = (page: number) =>
    this.change(page + 1, (pages) => [
      ...pages.slice(0, page + 1),
      { from: page },
      ...pages.slice(page + 1),
    ]);
  remove = async (page: number) => {
    this.setState({ menu: null });
    if (
      this.ink[page]?.length &&
      !(await vexComfirmAsync(
        "Delete this page and everything written on it?",
        "Delete"
      ))
    ) {
      return;
    }
    const { current } = this.state;
    await this.change(
      Math.max(0, page < current || page === current ? current - 1 : current),
      (pages) => pages.filter((_, index) => index !== page)
    );
  };
  setPaper = (page: number) => {
    const { paper } = this.state;
    return this.change(page, (pages) =>
      pages.map((slot, index) => (index === page ? { ...slot, paper } : slot))
    );
  };
  // Dropped somewhere else: the file's pages take the new order
  handleMoved = () => {
    const order = this.state.pages.map((page) => page.id);
    if (order.every((id, index) => id === index)) return;
    const current = order.indexOf(this.state.current);
    this.change(current, (pages) => order.map((id) => pages[id]));
  };

  renderCell = (item: PageItem, index: number) => {
    const { t } = this.props;
    const { current, menu, version, bookmarked, pages } = this.state;
    const isCurrent = item.id === current;
    return (
      <div
        key={item.id}
        className={"page-cell" + (isCurrent ? " is-current" : "")}
        ref={isCurrent ? this.currentCell : undefined}
      >
        <button
          type="button"
          className="page-cell-picture"
          aria-label={t("Page") + " " + (index + 1)}
          aria-current={isCurrent ? "page" : undefined}
          onClick={() => this.close(item.id)}
        >
          {this.pdf && (
            <PageThumb
              key={version}
              pdf={this.pdf}
              page={item.id}
              ink={this.ink[item.id] || NO_INK}
              width={THUMB_WIDTH}
            />
          )}
          {bookmarked.includes(item.id) && (
            <span className="page-cell-bookmark">
              <PhoneIcon name="bookmark" size={20} filled />
            </span>
          )}
        </button>
        <div className="page-cell-foot">
          <span>{index + 1}</span>
          {this.isNotebook() && (
            <button
              type="button"
              className="page-cell-more"
              aria-label={t("More")}
              aria-expanded={menu === item.id}
              onClick={() =>
                this.setState({ menu: menu === item.id ? null : item.id })
              }
            >
              <PhoneIcon name="moreHorizontal" size={20} />
            </button>
          )}
          {menu === item.id && (
            <div className="page-cell-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => this.addPage(item.id)}
              >
                <PhoneIcon name="plus" size={18} />
                {t("Add page after")}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => this.duplicate(item.id)}
              >
                <PhoneIcon name="copy" size={18} />
                {t("Duplicate")}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => this.setState({ menu: null, paperFor: item.id })}
              >
                <PhoneIcon name="note" size={18} />
                {t("Change paper")}
              </button>
              {pages.length > 1 && (
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => this.remove(item.id)}
                >
                  <PhoneIcon name="trash" size={18} />
                  {t("Delete")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };
  renderPaper = (page: number) => {
    const { t } = this.props;
    const { paper } = this.state;
    const setPaper = (change: Partial<typeof paper>) =>
      this.setState({ paper: { ...paper, ...change } });
    return (
      <div
        className="page-paper-backdrop"
        onClick={(event) => {
          if (event.target === event.currentTarget) this.stepBack();
        }}
      >
        <div
          className="page-paper"
          role="dialog"
          aria-modal="true"
          aria-label={t("Change paper")}
        >
          <h3>{t("Change paper")}</h3>
          <PaperPicker style={paper} onChange={setPaper} t={t} />
          {hasSpacing(paper.paper) && (
            <div className="notebook-field">
              <span className="notebook-label">{t("Line spacing")}</span>
              <div
                className="page-paper-spacing"
                role="radiogroup"
                aria-label={t("Line spacing")}
              >
                {LINE_SPACINGS.map((item) => (
                  <button
                    type="button"
                    key={item.value}
                    role="radio"
                    aria-checked={paper.spacing === item.value}
                    className={paper.spacing === item.value ? "is-active" : ""}
                    onClick={() => setPaper({ spacing: item.value })}
                  >
                    {t(item.label)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="page-paper-actions">
            <button type="button" onClick={this.stepBack}>
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="is-primary"
              onClick={() => this.setPaper(page)}
            >
              {t("Use this paper")}
            </button>
          </div>
        </div>
      </div>
    );
  };

  render() {
    const { t } = this.props;
    const { pages, isLoading, isBusy, isFailed, paperFor } = this.state;
    const isNotebook = this.isNotebook();
    return (
      <div
        className={"page-manager" + (isBusy ? " is-busy" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={t("Pages")}
        aria-busy={isBusy || isLoading}
        onClick={() => {
          if (this.state.menu !== null) this.setState({ menu: null });
        }}
      >
        <header className="page-manager-head">
          <button
            type="button"
            className="page-manager-close"
            aria-label={t("Close")}
            onClick={() => this.close()}
          >
            <PhoneIcon name="close" />
          </button>
          <h2>{t("Pages")}</h2>
          <button
            type="button"
            className="page-manager-add"
            disabled={isBusy || isLoading || isFailed}
            onClick={() => this.addPage(this.state.current)}
          >
            <PhoneIcon name="plus" size={18} />
            {t("Add page")}
          </button>
        </header>
        {isFailed ? (
          <p className="page-manager-note">{t("Couldn't open the pages")}</p>
        ) : (
          <div
            className="page-manager-scroll"
            onClick={(event) => {
              // A page's own buttons don't close the menu they open
              if ((event.target as HTMLElement).closest(".page-cell-foot")) {
                event.stopPropagation();
              }
            }}
          >
            {isNotebook && pages.length > 1 && (
              <p className="page-manager-note">{t("Drag pages to move them")}</p>
            )}
            <ReactSortable
              className="page-grid"
              list={pages}
              setList={(next) =>
                this.setState({ pages: next.map(({ id }) => ({ id })) })
              }
              disabled={!isNotebook || isBusy}
              animation={180}
              delay={220}
              delayOnTouchOnly={true}
              scroll={true}
              scrollSensitivity={90}
              scrollSpeed={16}
              forceFallback={true}
              fallbackTolerance={6}
              filter=".page-cell-foot button"
              preventOnFilter={false}
              onEnd={() => setTimeout(this.handleMoved)}
            >
              {pages.map(this.renderCell)}
            </ReactSortable>
          </div>
        )}
        {paperFor !== null && this.renderPaper(paperFor)}
      </div>
    );
  }
}

export default PageManager;
