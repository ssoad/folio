import { connect } from "react-redux";
import { withTranslation } from "react-i18next";
import { stateType } from "../../store";
import PageManager from "./component";

const mapStateToProps = (state: stateType) => ({
  currentBook: state.book.currentBook,
});
export default connect(mapStateToProps)(
  withTranslation()(PageManager as any) as any
);
