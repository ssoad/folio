// Notebooks: a PDF of empty pages made on the device and added to the
// library like any book, so it opens in the reader with every drawing tool,
// syncs, and exports, as in notes apps.

import { PDFDocument, PDFEmbeddedPage, PDFHexString, PDFName, PDFPage, rgb } from "pdf-lib";
import {
  NOTEBOOK_SUBJECT,
  PaperStyle,
  paperFromText,
  paperHex,
  paperMarks,
  paperToText,
} from "./notebookPaper";

// A4, in points
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
const NOTEBOOK_PAGES = 20;

export interface NotebookOptions {
  title: string;
  style: PaperStyle;
  isLandscape?: boolean;
  pages?: number;
}

const pdfColor = (hex: string) =>
  rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255
  );

const drawPaper = (
  page: PDFPage,
  style: PaperStyle,
  width: number,
  height: number
) => {
  if (style.color !== "white") {
    page.drawRectangle({
      x: 0,
      y: 0,
      width,
      height,
      color: pdfColor(paperHex(style.color)),
    });
  }
  // Marks are measured from the top, PDFs from the bottom
  for (const mark of paperMarks(style, width, height)) {
    if (mark.kind === "dot") {
      page.drawCircle({
        x: mark.x,
        y: height - mark.y,
        size: mark.r,
        color: pdfColor(mark.color),
      });
    } else if (mark.kind === "box") {
      page.drawRectangle({
        x: mark.x,
        y: height - mark.y - mark.h,
        width: mark.w,
        height: mark.h,
        borderWidth: mark.width,
        borderColor: pdfColor(mark.color),
      });
    } else {
      page.drawLine({
        start: { x: mark.x1, y: height - mark.y1 },
        end: { x: mark.x2, y: height - mark.y2 },
        thickness: mark.width,
        color: pdfColor(mark.color),
      });
    }
  }
};

// Each page remembers its own paper, so one added after it, or a page
// given another paper, can match
const PAPER_KEY = PDFName.of("FolioPaper");
export const pagePaper = (page: PDFPage): PaperStyle | null => {
  const value = page.node.get(PAPER_KEY);
  return value instanceof PDFHexString
    ? paperFromText(value.decodeText())
    : null;
};

/**
 * Makes pages of this paper. It's drawn once and placed on each page (one
 * shared form), which keeps a dotted notebook small and quick to show.
 */
export const paperPrinter = (doc: PDFDocument) => {
  const forms = new Map<string, Promise<PDFEmbeddedPage | null>>();
  const formOf = async (style: PaperStyle, width: number, height: number) => {
    if (style.paper === "blank" && style.color === "white") return null;
    const template = await PDFDocument.create();
    drawPaper(template.addPage([width, height]), style, width, height);
    const [form] = await doc.embedPdf(await template.save(), [0]);
    return form;
  };
  return async (page: PDFPage, style: PaperStyle) => {
    const { width, height } = page.getSize();
    const key = `${paperToText(style)}:${width.toFixed(1)}x${height.toFixed(1)}`;
    if (!forms.has(key)) forms.set(key, formOf(style, width, height));
    const form = await forms.get(key)!;
    if (form) page.drawPage(form, { x: 0, y: 0 });
    page.node.set(PAPER_KEY, PDFHexString.fromText(paperToText(style)));
  };
};

export const createNotebook = async (options: NotebookOptions) => {
  const { title, style, isLandscape, pages = NOTEBOOK_PAGES } = options;
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator("Folio");
  doc.setSubject(NOTEBOOK_SUBJECT + paperToText(style));
  // Two notebooks made alike are still two notebooks (the library tells
  // books apart by their contents)
  doc.setKeywords([
    Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
  ]);
  const print = paperPrinter(doc);
  const size: [number, number] = isLandscape
    ? [PAGE_HEIGHT, PAGE_WIDTH]
    : [PAGE_WIDTH, PAGE_HEIGHT];
  for (let i = 0; i < pages; i++) await print(doc.addPage(size), style);
  const bytes = await doc.save();
  const fileName = title.replace(/[/\\?%*:|"<>]/g, "-").trim() || "Notebook";
  return new File([bytes.slice().buffer as ArrayBuffer], fileName + ".pdf", {
    type: "application/pdf",
  });
};
