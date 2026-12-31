import React, { useEffect, useRef } from "react";
import { PaperStyle, paintPaper } from "../../utils/file/notebookPaper";

// A small picture of a notebook page, drawn as the page itself will be
const PaperPreview: React.FC<{
  style: PaperStyle;
  // In CSS pixels
  width: number;
  isLandscape?: boolean;
  // Shows this much of the page (0..1 of its width), so lines can be seen
  // in a small preview
  part?: number;
  className?: string;
}> = ({ style, width, isLandscape, part = 1, className }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pageWidth, pageHeight] = isLandscape ? [842, 595] : [595, 842];
  const height = Math.round((width * pageHeight) / pageWidth);
  const { paper, color, spacing } = style;
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!canvas.current || !ctx) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.current.width = width * ratio;
    canvas.current.height = height * ratio;
    paintPaper(
      ctx,
      { paper, color, spacing },
      pageWidth,
      pageHeight,
      (width * ratio) / (pageWidth * part)
    );
  }, [paper, color, spacing, width, height, pageWidth, pageHeight, part]);
  return (
    <canvas
      ref={canvas}
      className={className}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
};

export default PaperPreview;
