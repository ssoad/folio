import React from "react";
import { isCompact, isNativeApp, isTouchDevice } from "../../utils/platform";
import { ViewerProps, ViewerState } from "./interface";
import { withRouter } from "react-router-dom";
import BookUtil from "../../utils/file/bookUtil";
import PopupMenu from "../../components/popups/popupMenu";
import { syncHighlightColors } from "../../utils/reader/highlightStyle";
import {
  bindMarkMode,
  isMarkMode,
  syncInk,
  syncNativeInk,
} from "../../utils/reader/markMode";
import Background from "../../components/background";
import StyleUtil from "../../utils/reader/styleUtil";
import "./index.css";
import { htmlMouseEvent } from "../../utils/reader/mouseEvent";
import ImageViewer from "../../components/imageViewer";
import { getIframeDoc } from "../../utils/reader/docUtil";
import PopupBox from "../../components/popups/popupBox";
import Note from "../../models/Note";
import PageWidget from "../pageWidget";
import {
  BRUSH_COLORS,
  BRUSH_WIDTHS,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  SHAPE_TYPES,
  TEXT_COLORS,
  clearComicTemp,
  getDefaultOcrEngine,
  getDefaultOcrLang,
  getOcrCache,
  getPageWidth,
  getParserRegex,
  getPdfPassword,
  getTarBuffer,
  getTarEntries,
  getTextRules,
  getZipBuffer,
  getZipEntries,
  isReadingAidMode,
  isReadingRawPDF,
  isSameRect,
  saveOcrCache,
  throttle,
} from "../../utils/common";
import _ from "underscore";
import { ConfigService } from "../../assets/lib/kookit-extra-browser.min";
import * as Kookit from "../../assets/lib/kookit.min";
import PopupRefer from "../../components/popups/popupRefer";
import DatabaseService from "../../utils/storage/databaseService";
import { BookHelper } from "../../assets/lib/kookit.min";
import { parseWithSystemOCR } from "../../utils/request/common";
import {
  canUseProFeature,
  selfHostedOcr,
} from "../../utils/request/selfHosted";
import { isElectron } from "react-device-detect";
declare var window: any;
let lock = false; //prevent from clicking too fasts

// The reader is dark with the dark background, or with no background of its
// own under the dark app theme (as components/background paints it). PDFs
// need to know, since their pages can't take the theme's text colour.
const isReaderDark = () => {
  const backgroundColor = ConfigService.getReaderConfig("backgroundColor");
  if (backgroundColor) {
    // Dark, Black, or any dark custom colour (rgba() or #rrggbb)
    const hex = backgroundColor.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i);
    const [r, g, b] = hex
      ? hex.slice(1, 4).map((x) => parseInt(x, 16))
      : (backgroundColor.match(/[\d.]+/g) || []).map(Number);
    if (r === undefined || g === undefined || b === undefined) return false;
    return 0.299 * r + 0.587 * g + 0.114 * b < 110;
  }
  const skin = ConfigService.getReaderConfig("appSkin");
  return (
    skin === "night" ||
    (skin === "system" && ConfigService.getReaderConfig("isOSNight") === "yes")
  );
};

// PDFs are inverted for dark reading. The engine doesn't keep that in step
// with the theme (a PDF opened in Dark stayed light, and one switched to a
// light theme could stay inverted on a white page, its text washed out), and
// it inverts the drawing layer along with the page, so each page is set here.
// Pages render as they scroll in.
const PDF_DARK_FILTER = "invert(1) hue-rotate(180deg) contrast(0.95)";
const syncPdfInversion = (bookKey: string) => {
  const isDark = isReaderDark();
  const filter = isDark ? PDF_DARK_FILTER : "none";
  const outer = document.querySelector<HTMLIFrameElement>("#page-area iframe");
  // Highlights in the book's page and in each PDF page follow the theme too
  if (outer?.contentDocument) syncHighlightColors(outer.contentDocument, isDark);
  const frames = outer?.contentDocument?.querySelectorAll("iframe") || [];
  frames.forEach((frame) => {
    const pageDoc = (frame as HTMLIFrameElement).contentDocument;
    if (pageDoc) {
      syncHighlightColors(pageDoc, isDark);
      // PDF pages are added as the book scrolls. The tools work on every
      // screen: with a mouse or pen too
      bindMarkMode(pageDoc);
      // Freehand ink drawn on PDF pages
      syncInk(pageDoc, bookKey, isDark);
    }
    (frame as HTMLIFrameElement).contentDocument
      ?.querySelectorAll<HTMLElement>(".koodoPDFLayer")
      .forEach((layer) => {
        // Only the rendered page is inverted: drawings on top (pen,
        // highlighter) keep their colours instead of turning dark brown
        if (layer.style.filter !== "none") layer.style.filter = "none";
        // Each page has an edge, so it's clear where one ends (the gaps
        // between pages aren't paper). The engine scales the page, so the
        // line is sized to come out a pixel wide.
        const scaled = /scale\(([\d.]+)\)/.exec(layer.style.transform);
        const k = scaled ? 1 / (parseFloat(scaled[1]) || 1) : 1;
        const edge = `0 0 0 ${k.toFixed(2)}px rgba(128, 128, 128, 0.4), 0 ${(
          2 * k
        ).toFixed(2)}px ${(7 * k).toFixed(2)}px rgba(0, 0, 0, 0.14)`;
        if (layer.dataset.folioEdge !== edge) {
          layer.dataset.folioEdge = edge;
          layer.style.boxShadow = edge;
        }
        const page = layer.querySelector<HTMLElement>(":scope > #canvas");
        if (page && page.style.filter !== filter) page.style.filter = filter;
      });
  });
  // The native ink layer follows the theme and page size
  syncNativeInk();
};

class Viewer extends React.Component<ViewerProps, ViewerState> {
  private resizeHandler: (() => void) | null = null;
  private _pendingRerender = false;
  private pdfInversionTimer = 0;
  lock: boolean;
  constructor(props: ViewerProps) {
    super(props);
    this.state = {
      cfiRange: null,
      contents: null,
      rect: null,
      key: "",
      isFirst: true,
      chapterTitle:
        ConfigService.getObjectConfig(
          this.props.currentBook.key,
          "recordLocation",
          {}
        ).chapterTitle || "",
      isDisablePopup: ConfigService.getReaderConfig("isDisablePopup") === "yes",
      isTouch: ConfigService.getReaderConfig("isTouch") === "yes",
      chapterDocIndex: parseInt(
        ConfigService.getObjectConfig(
          this.props.currentBook.key,
          "recordLocation",
          {}
        ).chapterDocIndex || 0
      ),
      pageOffset: "",
      pageWidth: "",
      chapter: "",
      rendition: null,
    };
    this.lock = false;
  }
  UNSAFE_componentWillMount() {
    this.props.handleFetchBookmarks();
    this.props.handleFetchNotes();
    this.props.handleFetchBooks();
    this.props.handleFetchPlugins();
  }
  componentDidMount() {
    // Only PDF pages have these layers; other books cost a lookup
    this.pdfInversionTimer = window.setInterval(
      () => syncPdfInversion(this.props.currentBook?.key || ""),
      600
    );
    this.handleRenderBook();
    //make sure page width is always 12 times, section = Math.floor(element.clientWidth / 12), or text will be blocked
    this.setState(
      getPageWidth(
        this.props.readerMode,
        this.props.scale,
        parseInt(this.props.margin),
        this.props.isNavLocked,
        this.props.isSettingLocked || this.props.isDockedRight
      )
    );
    // 刷新页面后，若 popupBox 处于固定右侧状态，自动恢复显示 popupAssist
    if (this.props.isDockedRight) {
      this.props.handleMenuMode("assistant");
      this.props.handleOpenMenu(true);
    }
    this.props.handleRenderBookFunc(this.handleRenderBook);
    let lastWindowWidth = window.innerWidth;
    this.resizeHandler = throttle(() => {
      const newWidth = window.innerWidth;
      if (newWidth === lastWindowWidth) {
        return;
      }
      lastWindowWidth = newWidth;
      this.setState(
        getPageWidth(
          this.props.readerMode,
          this.props.scale,
          parseInt(this.props.margin),
          this.props.isNavLocked,
          this.props.isSettingLocked || this.props.isDockedRight
        )
      );
      if (lock) {
        this._pendingRerender = true;
      } else {
        this.handleRenderBook();
      }
    });
    window.addEventListener("resize", this.resizeHandler);
  }
  componentWillUnmount() {
    window.clearInterval(this.pdfInversionTimer);
    if (this.resizeHandler) {
      window.removeEventListener("resize", this.resizeHandler);
      this.resizeHandler = null;
    }
  }
  async UNSAFE_componentWillReceiveProps(nextProps: ViewerProps) {
    if (
      nextProps.margin !== this.props.margin ||
      nextProps.scale !== this.props.scale ||
      nextProps.readerMode !== this.props.readerMode ||
      nextProps.isNavLocked !== this.props.isNavLocked ||
      nextProps.isSettingLocked !== this.props.isSettingLocked ||
      nextProps.isDockedRight !== this.props.isDockedRight
    ) {
      this.setState(
        getPageWidth(
          nextProps.readerMode,
          nextProps.scale,
          parseInt(nextProps.margin),
          nextProps.isNavLocked,
          nextProps.isSettingLocked || nextProps.isDockedRight
        )
      );
    }
  }
  handleHighlight = async (rendition: any) => {
    if (!rendition) return;
    let highlighters: any = await DatabaseService.getRecordsByBookKey(
      this.props.currentBook.key,
      "notes"
    );
    if (!highlighters) return;
    let highlightersByChapter = highlighters.filter((item: Note) => {
      let cfi = JSON.parse(item.cfi);
      if (cfi.cfi) {
        // epub from 1.5.2 or older
        return (
          item.chapter ===
          rendition.getChapterDoc()[this.state.chapterDocIndex].label
        );
      } else if (cfi.fingerprint) {
        // pdf from 1.7.4 or older
        return cfi.page - 1 === this.state.chapterDocIndex;
      } else {
        return item.chapterIndex === this.state.chapterDocIndex;
      }
    });
    if (this.props.currentBook.format === "PDF") {
      highlightersByChapter = highlightersByChapter.map((item: Note) => {
        let cfi = JSON.parse(item.cfi);
        if (cfi.fingerprint) {
          item.chapterIndex = cfi.page - 1;
          cfi.chapterDocIndex = cfi.page - 1 + "";
          cfi.chapterHref = "title" + (cfi.page - 1);
          item.cfi = JSON.stringify(cfi);
        }

        return item;
      });
    }
    await rendition.renderHighlighters(
      highlightersByChapter,
      this.handleNoteClick
    );
    if (
      isReadingRawPDF(this.props.currentBook) &&
      (this.props.readerMode === "double" || this.props.readerMode === "scroll")
    ) {
      let highlightersByChapter = highlighters.filter((item: Note) => {
        let cfi = JSON.parse(item.cfi);
        if (cfi.fingerprint) {
          // pdf from 1.7.4 or older
          return cfi.page === this.state.chapterDocIndex;
        } else {
          return item.chapterIndex === this.state.chapterDocIndex + 1;
        }
      });
      if (this.props.currentBook.format === "PDF") {
        highlightersByChapter = highlightersByChapter.map((item: Note) => {
          let cfi = JSON.parse(item.cfi);
          if (cfi.fingerprint) {
            item.chapterIndex = cfi.page - 1;
            cfi.chapterDocIndex = cfi.page - 1 + "";
            cfi.chapterHref = "title" + (cfi.page - 1);
            item.cfi = JSON.stringify(cfi);
          }

          return item;
        });
      }
      await rendition.renderHighlighters(
        highlightersByChapter,
        this.handleNoteClick
      );
    }
  };
  handleNoteClick = (event: Event) => {
    this.props.handleNoteKey((event.target as any).dataset.key);
    this.props.handleMenuMode("note");
    this.props.handleOpenMenu(true);
  };
  handleRenderBook = async () => {
    if (lock) return;
    let { key, path, format, name } = this.props.currentBook;
    if (ConfigService.getAllListConfig("seperateStyleBooks").includes(key)) {
      window.currentBookKey = key;
      this.props.handleBackgroundColor(
        ConfigService.getReaderConfig("backgroundColor") || ""
      );
    } else {
      window.currentBookKey = "";
    }
    this.props.handleHtmlBook(null);
    if (this.state.rendition) {
      this.state.rendition.removeContent();
    }
    let result;
    let isCacheExsit = await BookUtil.isBookExist("cache-" + key, "zip", path);
    if (
      isElectron &&
      (this.props.currentBook.format === "CBZ" ||
        this.props.currentBook.format === "CBT")
    ) {
      result = new ArrayBuffer(0);
      clearComicTemp();
    } else {
      result = await BookUtil.fetchBook(
        isCacheExsit ? "cache-" + key : key,
        isCacheExsit ? "zip" : format.toLowerCase(),
        true,
        path
      );
    }

    const crop = ConfigService.getObjectConfig(
      this.props.currentBook.key,
      "pdfCrop",
      null
    );
    let pdfCrop;
    if (crop) {
      const top = Number(crop.top) || 0;
      const bottom = Number(crop.bottom) || 0;
      const left = Number(crop.left) || 0;
      const right = Number(crop.right) || 0;
      if (top !== 0 || bottom !== 0 || left !== 0 || right !== 0) {
        pdfCrop = { top, bottom, left, right };
      }
    }
    const ocrLangKey =
      this.props.currentBook.description.indexOf("scanned") > -1
        ? "scannedOcrLang"
        : "textOcrLang";
    let rendition = BookHelper.getRendition(
      result,
      {
        format: isCacheExsit ? "CACHE" : format,
        readerMode: this.props.readerMode,
        charset: this.props.currentBook.charset,
        animation: ConfigService.getReaderConfig("animation") || "none",
        convertChinese: ConfigService.getReaderConfig("convertChinese"),
        bookLayout: ConfigService.getReaderConfig("bookLayout") || "",
        textRules: getTextRules(this.props.currentBook.key),
        codeHighlight: ConfigService.getReaderConfig("codeHighlight") || "",
        parserRegex: getParserRegex(
          this.props.currentBook.format,
          this.props.currentBook.key
        ),
        fullTranslationMode:
          ConfigService.getAllListConfig("fullTranslationBooks").includes(
            this.props.currentBook.key
          ) && canUseProFeature("ai")
            ? ConfigService.getReaderConfig("fullTranslationMode")
            : "no",
        textOrientation: ConfigService.getReaderConfig("textOrientation"),
        isDarkMode: isReaderDark() ? "yes" : "no",
        backgroundColor: ConfigService.getReaderConfig("backgroundColor"),
        isMobile: "no",
        isIndent: ConfigService.getReaderConfig("isIndent"),
        isHyphenation: ConfigService.getReaderConfig("isHyphenation"),
        isStartFromEven: ConfigService.getReaderConfig("isStartFromEven"),
        isShowTotalPage: ConfigService.getReaderConfig("isShowTotalPage"),
        isAllowScript: ConfigService.getReaderConfig("isAllowScript"),
        isBionic: ConfigService.getReaderConfig("isBionic"),
        isParagraphMode: ConfigService.getReaderConfig("isParagraphMode"),
        isReadingRuler: ConfigService.getReaderConfig("isReadingRuler"),
        isSpeedReading: ConfigService.getReaderConfig("isSpeedReading"),
        speedReadingSpeed: parseFloat(
          ConfigService.getReaderConfig("speedReadingSpeed") || "300"
        ),
        readingRulerLineHeight: parseFloat(
          ConfigService.getReaderConfig("readingRulerLineHeight") || "3"
        ),
        readingRulerBackgroundOpacity: parseFloat(
          ConfigService.getReaderConfig("readingRulerBackgroundOpacity") ||
            "0.6"
        ),
        isEnableKoReaderSync:
          ConfigService.getReaderConfig("isEnableKoReaderSync") === "yes",
        password: getPdfPassword(this.props.currentBook),
        pdfCrop,
        scale: parseFloat(this.props.scale),
        isConvertPDF: ConfigService.getAllListConfig(
          "convertPDFBooks"
        ).includes(this.props.currentBook.key)
          ? "yes"
          : "no",
        ocrLang: getDefaultOcrLang(
          getDefaultOcrEngine(this.props.currentBook),
          this.props.currentBook
        ),
        externalWorker: {
          // Paddle and Tesseract run inside the engine
          recognize:
            getDefaultOcrEngine(this.props.currentBook) === "selfhosted-ocr"
              ? selfHostedOcr
              : parseWithSystemOCR,
        },
        // Self-hosted OCR returns plain text like system OCR, so the engine
        // handles it through the same path
        ocrEngine:
          getDefaultOcrEngine(this.props.currentBook) === "selfhosted-ocr"
            ? "system-ocr"
            : getDefaultOcrEngine(this.props.currentBook),
        serverRegion: "global",
        paraSpacingValue:
          ConfigService.getReaderConfig("paraSpacingValue") || "1.5",
        titleSizeValue:
          ConfigService.getReaderConfig("titleSizeValue") || "1.2",
        isScannedPDF:
          this.props.currentBook.description.indexOf("scanned") > -1
            ? "yes"
            : "no",
        brushColor:
          ConfigService.getReaderConfig("annotationBrushColor") ||
          BRUSH_COLORS[0],
        brushWidth: parseFloat(
          ConfigService.getReaderConfig("annotationBrushWidth") ||
            BRUSH_WIDTHS[1] + ""
        ),
        annotationStyle:
          ConfigService.getReaderConfig("annotationStyle") || "brush",
        highlighterColor:
          ConfigService.getReaderConfig("annotationHighlighterColor") ||
          HIGHLIGHTER_COLORS[0],
        highlighterWidth: parseFloat(
          ConfigService.getReaderConfig("annotationHighlighterWidth") ||
            HIGHLIGHTER_WIDTHS[1] + ""
        ),
        highlighterOpacity: parseFloat(
          ConfigService.getReaderConfig("annotationHighlighterOpacity") || "0.4"
        ),
        shapeType:
          ConfigService.getReaderConfig("annotationShapeType") ||
          SHAPE_TYPES[0],
        shapeColor:
          ConfigService.getReaderConfig("annotationShapeColor") ||
          BRUSH_COLORS[0],
        shapeWidth: parseFloat(
          ConfigService.getReaderConfig("annotationShapeWidth") ||
            BRUSH_WIDTHS[1] + ""
        ),
        textSize: parseFloat(
          ConfigService.getReaderConfig("annotationTextSize") || "24"
        ),
        textFont:
          ConfigService.getReaderConfig("annotationTextFont") || "sans-serif",
        textColor:
          ConfigService.getReaderConfig("annotationTextColor") ||
          TEXT_COLORS[0],
        isKeepPDFBackground: ConfigService.getReaderConfig(
          "isKeepPDFBackground"
        ),
        getTarBuffer: getTarBuffer,
        getZipBuffer: getZipBuffer,
        getTarEntries: getTarEntries,
        getZipEntries: getZipEntries,
        filePath: BookUtil.getBookPath(this.props.currentBook),
        bookKey: this.props.currentBook.key,
        getOcrCache: getOcrCache,
        saveOcrCache: saveOcrCache,
      },
      Kookit
    );
    if (this.props.currentBook.format === "TXT") {
      let bookLocation = ConfigService.getObjectConfig(
        this.props.currentBook.key,
        "recordLocation",
        {}
      );
      await rendition.renderTo(
        document.getElementById("page-area"),
        bookLocation
      );
    } else {
      await rendition.renderTo(document.getElementById("page-area"));
    }

    await this.handleRest(rendition);
    this.props.handleReadingState(true);

    ConfigService.setListConfig(this.props.currentBook.key, "recentBooks");
    document.title = name + " - Folio";
  };

  handleRest = async (rendition: any) => {
    htmlMouseEvent(
      rendition,
      this.props.currentBook.key,
      this.props.readerMode,
      this.props.currentBook.format,
      this.props.handleScale,
      this.props.renderBookFunc
    );
    let chapters = rendition.getChapter();
    let chapterDocs = rendition.getChapterDoc();
    let flattenChapters = rendition.flatChapter(chapters);
    this.props.handleHtmlBook({
      key: this.props.currentBook.key,
      chapters,
      flattenChapters,
      rendition: rendition,
    });
    this.setState({ rendition });
    if (isReadingRawPDF(this.props.currentBook)) {
      //ignore
    } else {
      StyleUtil.addDefaultCss(this.props.currentBook.key);
      await StyleUtil.applyReaderFonts(rendition);
    }

    let bookLocation: {
      text: string;
      count: string;
      chapterTitle: string;
      chapterDocIndex: string;
      chapterHref: string;
      percentage: string;
      cfi: string;
      page: string;
      xpath: string;
    } = ConfigService.getObjectConfig(
      this.props.currentBook.key,
      "recordLocation",
      {}
    );
    if (chapterDocs.length > 0) {
      if (
        ConfigService.getReaderConfig("isEnableKoReaderSync") === "yes" &&
        bookLocation.xpath
      ) {
        await rendition.goToXpath(bookLocation.xpath);
      } else {
        await rendition.goToPosition(
          JSON.stringify({
            text: bookLocation.text || "",
            chapterTitle: bookLocation.chapterTitle || "",
            page: bookLocation.page || "",
            chapterDocIndex: bookLocation.chapterDocIndex || 0,
            chapterHref: bookLocation.chapterHref || "",
            count: bookLocation.hasOwnProperty("cfi")
              ? "ignore"
              : bookLocation.count || 0,
            percentage: bookLocation.percentage,
            cfi: bookLocation.cfi,
            isFirst: true,
          })
        );
      }
    }
    rendition.on("rendered", async () => {
      this.handleLocation();
      let bookLocation: {
        text: string;
        count: string;
        chapterTitle: string;
        chapterDocIndex: string;
        chapterHref: string;
      } = ConfigService.getObjectConfig(
        this.props.currentBook.key,
        "recordLocation",
        {}
      );

      let chapter =
        bookLocation.chapterTitle ||
        (this.props.htmlBook && this.props.htmlBook.flattenChapters[0]
          ? ""
          : "Unknown chapter");
      let chapterDocIndex = 0;
      if (bookLocation.chapterDocIndex) {
        chapterDocIndex = parseInt(bookLocation.chapterDocIndex);
      } else {
        chapterDocIndex =
          bookLocation.chapterTitle && this.props.htmlBook
            ? _.findLastIndex(
                this.props.htmlBook.flattenChapters.map((item) => {
                  item.label = item.label.trim();
                  return item;
                }),
                {
                  label: bookLocation.chapterTitle.trim(),
                }
              )
            : 0;
      }
      this.props.handleCurrentChapter(chapter);
      this.props.handleCurrentChapterIndex(chapterDocIndex);

      this.setState({
        chapter,
        chapterDocIndex,
      });
      if (isReadingRawPDF(this.props.currentBook)) {
        //ignore
      } else {
        StyleUtil.addDefaultCss(this.props.currentBook.key);
        await StyleUtil.applyReaderFonts(rendition);
      }
      // rendition.tranformText();
      this.handleBindGesture();
      await this.handleHighlight(rendition);
      lock = true;
      setTimeout(() => {
        lock = false;
        if (this._pendingRerender) {
          this._pendingRerender = false;
          this.handleRenderBook();
        }
      }, 1000);
      return false;
    });
    if (
      this.props.currentBook.format === "TXT" &&
      rendition.format !== "CACHE"
    ) {
      if (
        flattenChapters.length > 0 &&
        flattenChapters[0].label === "Chapter 0"
      ) {
        return;
      }
      setTimeout(async () => {
        await rendition.refreshContent();
        let chapters = rendition.getChapter();
        let flattenChapters = rendition.flatChapter(chapters);
        this.props.handleHtmlBook({
          key: this.props.currentBook.key,
          chapters,
          flattenChapters,
          rendition: rendition,
        });
      }, 1000);
    }
  };

  handleLocation = () => {
    if (!this.props.htmlBook) {
      return;
    }
    let position = this.props.htmlBook.rendition.getPosition();
    ConfigService.setObjectConfig(
      this.props.currentBook.key,
      position,
      "recordLocation"
    );
  };
  handleBindGesture = () => {
    let docs = getIframeDoc(
      this.props.currentBook.format,
      this.props.currentBook.key
    );
    for (let i = 0; i < docs.length; i++) {
      let doc = docs[i];
      if (!doc) continue;
      doc.addEventListener("click", () => {
        // On touch screens a tap on the page shows or hides the bars
        // (utils/reader/mouseEvent); closing them here too would undo that
        if (isCompact() || isTouchDevice()) return;
        this.props.handleLeaveReader("left");
        this.props.handleLeaveReader("right");
        this.props.handleLeaveReader("top");
        this.props.handleLeaveReader("bottom");
      });
      doc.addEventListener("pointerup", (event) => {
        if (isReadingRawPDF(this.props.currentBook)) {
          let ownerDoc = (event.target as HTMLElement).ownerDocument;
          let targetIframe = ownerDoc?.defaultView?.frameElement;
          let id = targetIframe?.getAttribute("id") || "";
          let chapterDocIndex = id ? parseInt(id.split("-").reverse()[0]) : 0;
          this.setState({ chapterDocIndex });
        }

        if (this.state.isDisablePopup) {
          const sel = doc?.getSelection();
          if (sel && sel.rangeCount > 0 && sel.toString().trim().length === 0) {
            let rect = sel.getRangeAt(0).getBoundingClientRect();
            this.setState({ rect });
          }
        }
        // Mark mode highlights on lift (utils/reader/markMode), no menu
        if (this.state.isDisablePopup || isMarkMode()) return;
        let selection = doc!.getSelection();
        if (
          !selection ||
          selection.rangeCount === 0 ||
          selection.toString().trim().length === 0
        ) {
          if (this.props.isOpenMenu && this.props.menuMode === "menu") {
            this.props.handleOpenMenu(false);
            this.props.handleMenuMode("");
            this.setState({ rect: null });
          }
          return;
        }

        var rect = selection.getRangeAt(0).getBoundingClientRect();
        if (!isSameRect(this.state.rect, rect)) {
          this.setState({ rect });
        }
      });
      // Touch screens: a long press selects text and cancels the pointer,
      // so there's no pointerup; open the popup once the selection settles
      // (and move it when the handles are dragged)
      if (isCompact() || isTouchDevice()) {
        let selectionTimer = 0;
        doc.addEventListener("selectionchange", () => {
          window.clearTimeout(selectionTimer);
          selectionTimer = window.setTimeout(() => {
            if (this.state.isDisablePopup || isMarkMode()) return;
            // If already in a sub-mode (note, dict, trans, assistant), do not overwrite rect or reopen menu
            if (
              this.props.isOpenMenu &&
              this.props.menuMode !== "menu" &&
              this.props.menuMode !== ""
            ) {
              return;
            }
            const selection = doc!.getSelection();
            if (
              !selection ||
              selection.rangeCount === 0 ||
              selection.toString().trim().length === 0
            ) {
              if (this.props.isOpenMenu && this.props.menuMode === "menu") {
                this.props.handleOpenMenu(false);
                this.props.handleMenuMode("");
                this.setState({ rect: null });
              }
              return;
            }
            if (isReadingRawPDF(this.props.currentBook)) {
              const id =
                doc!.defaultView?.frameElement?.getAttribute("id") || "";
              this.setState({
                chapterDocIndex: id ? parseInt(id.split("-").reverse()[0]) : 0,
              });
            }
            const newRect = selection.getRangeAt(0).getBoundingClientRect();
            if (!isSameRect(this.state.rect, newRect)) {
              this.setState({
                rect: newRect,
              });
            }
          }, 350);
        });
      }
      doc.addEventListener("contextmenu", (event) => {
        if (isReadingRawPDF(this.props.currentBook)) {
          let ownerDoc = (event.target as HTMLElement).ownerDocument;
          let targetIframe = ownerDoc?.defaultView?.frameElement;
          let id = targetIframe?.getAttribute("id") || "";
          let chapterDocIndex = id ? parseInt(id.split("-").reverse()[0]) : 0;
          this.setState({ chapterDocIndex });
        }
        // Folio's own popup replaces the system menu. The localhost check
        // keeps the browser's menu for debugging in the dev server; the
        // Android app is served from https://localhost too, so it's
        // excluded from that.
        if (
          isNativeApp() ||
          document.location.href.indexOf("localhost") === -1
        ) {
          event.preventDefault();
        }

        if (isMarkMode()) return;
        if (!this.state.isDisablePopup && !this.state.isTouch) return;

        if (
          !doc!.getSelection() ||
          doc!.getSelection()!.toString().trim().length === 0
        ) {
          if (this.props.isOpenMenu && this.props.menuMode === "menu") {
            this.props.handleOpenMenu(false);
            this.props.handleMenuMode("");
            this.setState({ rect: null });
          }
          return;
        }
        let selection = doc!.getSelection();

        if (!selection || selection.rangeCount === 0) return;
        var rect = selection.getRangeAt(0).getBoundingClientRect();
        if (!isSameRect(this.state.rect, rect)) {
          this.setState({ rect });
        }
      });
    }
  };
  render() {
    let isReadingAid =
      !isReadingRawPDF(this.props.currentBook) &&
      (this.props.isParagraphMode || this.props.isSpeedReading);
    return (
      <>
        {this.props.htmlBook && !isReadingAid ? (
          <PopupMenu
            {...({
              rendition: this.props.htmlBook.rendition,
              rect: this.state.rect,
              chapterDocIndex: this.state.chapterDocIndex,
              chapter: this.state.chapter,
            } as any)}
          />
        ) : null}
        {this.props.htmlBook ? (
          <PopupRefer
            {...({
              rendition: this.props.htmlBook.rendition,
              chapterDocIndex: this.state.chapterDocIndex,
            } as any)}
          />
        ) : null}
        {this.props.htmlBook &&
        (this.props.isDockedRight ||
          (this.props.isOpenMenu &&
            (this.props.menuMode === "dict" ||
              this.props.menuMode === "trans" ||
              this.props.menuMode === "assistant" ||
              this.props.menuMode === "note"))) ? (
          <PopupBox
            {...({
              rendition: this.props.htmlBook.rendition,
              rect: this.state.rect,
              chapterDocIndex: this.state.chapterDocIndex,
              chapter: this.state.chapter,
            } as any)}
          />
        ) : null}
        {this.props.htmlBook && this.props.currentBook.format !== "PDF" && (
          <ImageViewer
            {...({
              isShow: this.props.isShow,
              rendition: this.props.htmlBook.rendition,
              handleEnterReader: this.props.handleEnterReader,
              handleLeaveReader: this.props.handleLeaveReader,
            } as any)}
          />
        )}
        <div
          className={
            this.props.readerMode === "scroll" &&
            !isReadingAidMode(
              this.props.currentBook.format,
              this.props.currentBook.key
            )
              ? "html-viewer-page scrolling-html-viewer-page"
              : "html-viewer-page"
          }
          id="page-area"
          style={
            this.props.readerMode === "scroll" &&
            document.body.clientWidth >= 570
              ? {
                  // marginLeft: this.state.pageOffset,
                  // marginRight: this.state.pageOffset,
                  paddingLeft: "0px",
                  paddingRight: "0px",
                  left: this.state.pageOffset,
                  width: this.state.pageWidth,
                }
              : {
                  left: this.state.pageOffset,
                  width: this.state.pageWidth,
                }
          }
        ></div>
        <PageWidget />
        {this.props.isHideBackground ||
        this.props.textOrientation === "vertical" ||
        this.props.isShowPageBorder ||
        ((this.props.isParagraphMode ||
          this.props.isReadingRuler ||
          this.props.isSpeedReading) &&
          !isReadingRawPDF(this.props.currentBook)) ||
        this.props.isMergeWord ? null : this.props.currentBook.key ? (
          <Background />
        ) : null}
      </>
    );
  }
}
export default withRouter(Viewer as any);
