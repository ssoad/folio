import BookModel from "../../models/Book";
import { PaperStyle } from "../../utils/file/notebookPaper";

export interface PageManagerProps {
  currentBook: BookModel;
  // The page showing when it opened (0-based)
  page: number;
  // Closed on this page; isChanged when the book's file has new pages
  onClose: (page: number, isChanged: boolean) => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export interface PageItem {
  // The page's number in the file (0-based); the order is how it's shown
  id: number;
}

export interface PageManagerState {
  pages: PageItem[];
  // Goes up each time the file is read again
  version: number;
  current: number;
  bookmarked: number[];
  isLoading: boolean;
  isBusy: boolean;
  isFailed: boolean;
  // The page whose menu, or paper, is open (0-based)
  menu: number | null;
  paperFor: number | null;
  paper: PaperStyle;
}

// What's used of pdf.js (it's loaded as a script, without its types)
export interface PdfViewport {
  width: number;
  height: number;
}
export interface PdfPage {
  getViewport: (options: { scale: number }) => PdfViewport;
  render: (options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
  }) => { promise: Promise<void>; cancel: () => void };
}
export interface PdfFile {
  numPages: number;
  // 1-based
  getPage: (page: number) => Promise<PdfPage>;
}
export interface PdfTask {
  promise: Promise<PdfFile>;
  destroy: () => void;
}
