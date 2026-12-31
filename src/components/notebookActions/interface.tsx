export interface NotebookActionsProps {
  importBookFunc: (file: File) => Promise<void>;
  handleNotebookDialog: (isOpen: boolean) => void;
  t: (key: string) => string;
}
