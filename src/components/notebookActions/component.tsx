import React from "react";
import "./notebookActions.css";
import { NotebookActionsProps } from "./interface";
import { startQuickNote } from "../../utils/file/addNotebook";

// "New notebook" and "Quick note", side by side: over the notebooks and on
// the page that says there are none yet
const NotebookActions: React.FC<NotebookActionsProps> = (props) => (
  <div className="notebook-starts">
    <button
      type="button"
      className="notebook-start is-main"
      onClick={() => props.handleNotebookDialog(true)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
      {props.t("New notebook")}
    </button>
    <button
      type="button"
      className="notebook-start"
      onClick={() => startQuickNote(props.importBookFunc)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />
      </svg>
      {props.t("Quick note")}
    </button>
  </div>
);

export default NotebookActions;
