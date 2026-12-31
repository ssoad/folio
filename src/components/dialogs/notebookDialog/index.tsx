import { connect } from "react-redux";
import { withTranslation } from "react-i18next";
import { handleFetchBooks, handleNotebookDialog } from "../../../store/actions";
import { stateType } from "../../../store";
import NotebookDialog from "./component";

const mapStateToProps = (state: stateType) => ({
  importBookFunc: state.book.importBookFunc,
});
const actionCreator = { handleFetchBooks, handleNotebookDialog };
export default connect(
  mapStateToProps,
  actionCreator
)(withTranslation()(NotebookDialog as any) as any);
