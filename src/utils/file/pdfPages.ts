// Changes the pages of a PDF book: adds, copies, moves and removes pages,
// or gives one another paper.
//
// In a notebook any page can change, and the ink and bookmarks kept by page
// number move along with their pages. In other PDFs a page can only be
// added at the end, so the book's highlights and notes (also kept by page)
// stay where they are.

import { PDFDocument, PDFPage } from "pdf-lib";
import BookModel from "../../models/Book";
import Bookmark from "../../models/Bookmark";
import BookUtil from "./bookUtil";
import DatabaseService from "../storage/databaseService";
import { pagePaper, paperPrinter } from "./notebook";
import {
  DEFAULT_PAPER,
  PaperStyle,
  isNotebookText,
  paperOfSubject,
} from "./notebookPaper";
import { remapInkPages } from "../reader/inkStore";

export const isNotebook = (book?: { description?: string } | null) =>
  isNotebookText(book?.description);

const loadPdf = async (book: BookModel) => {
  const data = await BookUtil.fetchBook(book.key, "pdf", true, book.path);
  if (!data || typeof data === "boolean") throw new Error("Book not found");
  const buffer =
    data instanceof ArrayBuffer ? data : await (data as File).arrayBuffer();
  return PDFDocument.load(buffer, { ignoreEncryption: true });
};

const savePdf = async (book: BookModel, doc: PDFDocument) => {
  const bytes = await doc.save();
  await BookUtil.addBook(book.key, "pdf", bytes.slice().buffer as ArrayBuffer);
  // The library's record has the file's size, and on the desktop a file of
  // another size counts as damaged and is deleted (BookUtil.isBookExist)
  const record: BookModel | null = await DatabaseService.getRecord(
    book.key,
    "books"
  );
  if (record) {
    record.size = bytes.byteLength;
    await DatabaseService.updateRecord(record, "books");
  }
  book.size = bytes.byteLength;
};

/** A page as shown: its size, the right way up */
const shownSize = (page: PDFPage): [number, number] => {
  const { width, height } = page.getSize();
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  return turn === 90 || turn === 270 ? [height, width] : [width, height];
};

/** A page after the change: one from before, or a new one (0-based) */
export interface PageSlot {
  // The page it was; its ink and bookmarks come along. Not set: a new page
  from?: number;
  // A new page is this size, and has this paper unless another is given
  like?: number;
  // Reprints the page on this paper
  paper?: PaperStyle;
}

const moveBookmarks = async (bookKey: string, slots: PageSlot[]) => {
  const target = new Map<number, number>();
  slots.forEach((slot, to) => {
    if (slot.from !== undefined && !target.has(slot.from)) {
      target.set(slot.from, to);
    }
  });
  const bookmarks: Bookmark[] =
    (await DatabaseService.getRecordsByBookKey(bookKey, "bookmarks")) || [];
  for (const bookmark of bookmarks) {
    let place: Record<string, unknown>;
    try {
      place = JSON.parse(bookmark.cfi);
    } catch {
      continue;
    }
    const from = parseInt(String(place.chapterDocIndex));
    if (isNaN(from)) continue;
    const to = target.get(from);
    if (to === undefined) {
      await DatabaseService.deleteRecord(bookmark.key, "bookmarks");
    } else if (to !== from) {
      const cfi = JSON.stringify({
        ...place,
        chapterDocIndex: String(to),
        chapterHref: "title" + to,
        ...(place.chapterTitle === String(from)
          ? { chapterTitle: String(to) }
          : {}),
        percentage: String(to / slots.length),
      });
      await DatabaseService.updateRecord(
        { ...bookmark, cfi, percentage: String(to / slots.length) },
        "bookmarks"
      );
    }
  }
};

/**
 * Rebuilds a notebook's pages. `change` gets the pages as they are and
 * returns them as they should be.
 */
export const changeNotebookPages = async (
  book: BookModel,
  change: (pages: PageSlot[]) => PageSlot[]
) => {
  const doc = await loadPdf(book);
  const before = doc.getPages();
  const slots = change(before.map((_, from) => ({ from })));
  if (!slots.length) throw new Error("A notebook needs a page");
  const print = paperPrinter(doc);
  const fallback = paperOfSubject(doc.getSubject()) || DEFAULT_PAPER;
  const used = new Set<number>();
  const pages: PDFPage[] = [];
  for (const slot of slots) {
    const source = slot.from ?? slot.like ?? 0;
    const model = before[Math.min(source, before.length - 1)];
    if (slot.from === undefined || slot.paper) {
      const page = PDFPage.create(doc);
      page.setSize(...shownSize(model));
      await print(page, slot.paper || pagePaper(model) || fallback);
      pages.push(page);
    } else if (used.has(slot.from)) {
      const [copy] = await doc.copyPages(doc, [slot.from]);
      pages.push(copy);
    } else {
      pages.push(model);
    }
    if (slot.from !== undefined) used.add(slot.from);
  }
  for (let i = before.length - 1; i >= 0; i--) doc.removePage(i);
  pages.forEach((page) => doc.addPage(page));
  await savePdf(book, doc);
  remapInkPages(
    book.key,
    slots.map((slot) => slot.from ?? null)
  );
  await moveBookmarks(book.key, slots);
};

/**
 * Adds an empty page: after this one (0-based) in a notebook, on the same
 * paper; at the end of any other PDF. Returns the new page's number
 * (0-based).
 */
export const addPdfPage = async (
  book: BookModel,
  after: number,
  paper?: PaperStyle
) => {
  if (isNotebook(book)) {
    let at = 0;
    await changeNotebookPages(book, (pages) => {
      at = Math.max(0, Math.min(pages.length - 1, after)) + 1;
      return [
        ...pages.slice(0, at),
        { like: at - 1, paper },
        ...pages.slice(at),
      ];
    });
    return at;
  }
  const doc = await loadPdf(book);
  const count = doc.getPageCount();
  doc.addPage(shownSize(doc.getPage(count - 1)));
  await savePdf(book, doc);
  return count;
};
