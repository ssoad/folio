import React, { useEffect, useState } from "react";
import "./pagePill.css";
import PhoneIcon from "../readerPhone/phoneIcons";
import { pageInView } from "../../utils/reader/markMode";

// Which page of a notebook is showing, with the pages either side a tap
// away. The number opens the page finder.
const PagePill: React.FC<{
  total: number;
  t: (key: string) => string;
  onGo: (page: number) => void;
  onOpen: () => void;
  // On the last page, the way forward is a new page
  onAdd: () => void;
}> = ({ total, t, onGo, onOpen, onAdd }) => {
  const [page, setPage] = useState(0);
  useEffect(() => {
    // The pages scroll inside the book's own frame, which the engine
    // replaces as it draws: looking is simpler than listening to each one
    const look = () => {
      const shown = pageInView();
      if (shown !== undefined) setPage(shown);
    };
    look();
    const timer = window.setInterval(look, 350);
    return () => window.clearInterval(timer);
  }, []);
  if (!total) return null;
  const isLast = page >= total - 1;
  const go = (next: number) => {
    setPage(next);
    onGo(next);
  };
  return (
    <div className="page-pill" role="group" aria-label={t("Pages")}>
      <button
        type="button"
        aria-label={t("Previous page")}
        disabled={page <= 0}
        onClick={() => go(page - 1)}
      >
        <PhoneIcon name="back" size={18} />
      </button>
      <button
        type="button"
        className="page-pill-number"
        aria-label={t("Pages")}
        title={t("Pages")}
        onClick={onOpen}
      >
        <PhoneIcon name="pages" size={16} />
        {Math.min(page + 1, total)} / {total}
      </button>
      <button
        type="button"
        aria-label={t(isLast ? "Add page" : "Next page")}
        title={t(isLast ? "Add page" : "Next page")}
        onClick={() => (isLast ? onAdd() : go(page + 1))}
      >
        <PhoneIcon name={isLast ? "plus" : "next"} size={18} />
      </button>
    </div>
  );
};

export default PagePill;
