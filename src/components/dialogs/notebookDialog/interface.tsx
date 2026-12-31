import { PaperStyle } from "../../../utils/file/notebookPaper";

export interface NotebookDialogProps {
  importBookFunc: (file: File) => Promise<void>;
  handleNotebookDialog: (isOpen: boolean) => void;
  handleFetchBooks: () => void;
  t: (key: string) => string;
}

export interface NotebookDialogState {
  title: string;
  style: PaperStyle;
  cover: string;
  isLandscape: boolean;
  isCreating: boolean;
}
