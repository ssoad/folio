// Makes a notebook, adds it to the library and opens it: from the new
// notebook dialog, or in one tap as a quick note.

import toast from "react-hot-toast";
import i18n from "../../i18n";
import { ConfigService } from "../../assets/lib/kookit-extra-browser.min";
import BookModel from "../../models/Book";
import { calculateFileMD5 } from "../common";
import DatabaseService from "../storage/databaseService";
import BookUtil from "./bookUtil";
import CoverUtil from "./coverUtil";
import { setCustomCover } from "./pdfCover";
import {
  DEFAULT_PAPER,
  PaperStyle,
  paperFromText,
  paperToText,
} from "./notebookPaper";

// The last paper, cover and orientation chosen, offered again next time
const LAST_CONFIG = "folioLastNotebook";
export interface NotebookChoice {
  style: PaperStyle;
  // A cover's id (utils/file/notebookCovers), or "" for the first page
  cover: string;
  isLandscape: boolean;
}
export const lastNotebookChoice = (): NotebookChoice => {
  const [paper, cover, side] = (
    ConfigService.getReaderConfig(LAST_CONFIG) || ""
  ).split("|");
  return {
    style: paper ? paperFromText(paper) : DEFAULT_PAPER,
    cover: paper ? cover : "dusk",
    isLandscape: side === "landscape",
  };
};
const rememberChoice = (choice: NotebookChoice) =>
  ConfigService.setReaderConfig(
    LAST_CONFIG,
    [
      paperToText(choice.style),
      choice.cover,
      choice.isLandscape ? "landscape" : "portrait",
    ].join("|")
  );

type ImportBook = (file: File) => Promise<void>;

const addToLibrary = async (
  options: NotebookChoice & { title: string; pages?: number },
  importBook: ImportBook
): Promise<BookModel> => {
  const { createNotebook } = await import("./notebook");
  const file = await createNotebook(options);
  const md5 = await calculateFileMD5(file);
  await importBook(file);
  const book: BookModel | null = await BookUtil.getBookByMd5(md5);
  if (!book) throw new Error("The notebook wasn't added");
  book.name = options.title;
  if (options.cover) {
    const { coverImage } = await import("./notebookCovers");
    const image = coverImage(options.cover);
    if (image) {
      book.cover = image;
      await CoverUtil.addCover(book);
      setCustomCover(book.key, true);
    }
  }
  await DatabaseService.updateRecord(book, "books");
  return book;
};

export const addNotebook = async (
  options: NotebookChoice & { title: string },
  importBook: ImportBook
) => {
  rememberChoice(options);
  return addToLibrary(options, importBook);
};

/** "31 Dec, 16:31", for notebooks without a name */
export const dateTitle = (label: string) => {
  const lang = i18n.language || "en";
  const date = new Date();
  let when: string;
  try {
    when = date.toLocaleString(lang.replace(/([a-z]{2})([A-Z]{2})/, "$1-$2"), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    when = date.toLocaleString();
  }
  return `${label} ${when}`;
};

/** Opens a notebook just made, once the import has finished navigating */
export const openNotebook = (book: BookModel) =>
  new Promise<void>((resolve) =>
    setTimeout(() => resolve(BookUtil.redirectBook(book)), 180)
  );

let isStarting = false;
/**
 * A quick note: a few pages of the paper used last, with the first page as
 * its cover, open and ready to write in
 */
export const startQuickNote = async (importBook: ImportBook) => {
  if (isStarting) return;
  isStarting = true;
  try {
    const title = dateTitle(i18n.t("Quick note"));
    const choice = { ...lastNotebookChoice(), cover: "" };
    const book = await addToLibrary({ ...choice, title, pages: 5 }, importBook);
    await openNotebook(book);
  } catch (error) {
    console.error(error);
    toast.error(i18n.t("Couldn't make the notebook"));
  } finally {
    isStarting = false;
  }
};
