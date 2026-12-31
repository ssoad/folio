import { connect } from "react-redux";
import { withTranslation } from "react-i18next";
import { handleNotebookDialog } from "../../store/actions";
import { stateType } from "../../store";
import NotebookActions from "./component";

const mapStateToProps = (state: stateType) => ({
  importBookFunc: state.book.importBookFunc,
});
export default connect(mapStateToProps, { handleNotebookDialog })(
  withTranslation()(NotebookActions as any) as any
);
