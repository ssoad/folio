import React from "react";
import "./booklist.css";
import BookCardItem from "../../../components/bookCardItem";
import BookListItem from "../../../components/bookListItem";
import BookCoverItem from "../../../components/bookCoverItem";
import BookModel from "../../../models/Book";
import { BookListProps, BookListState } from "./interface";
import { ConfigService } from "../../../assets/lib/kookit-extra-browser.min";
import { Redirect, withRouter } from "react-router-dom";
import ViewMode from "../../../components/viewMode";
import SelectBook from "../../../components/selectBook";
import ContinueReading from "../../../components/continueReading";
import EmptyArt from "../../../components/emptyArt";
import NotebookActions from "../../../components/notebookActions";
import { isCompact, signalAppReady } from "../../../utils/platform";
import { Trans } from "react-i18next";
import Book from "../../../models/Book";
import { isElectron } from "react-device-detect";
import DatabaseService from "../../../utils/storage/databaseService";
import { throttle } from "../../../utils/common";
declare var window: any;
let currentBookMode = "home";
function getBookCountPerPage() {
  const container = document.querySelector(
    ".book-list-container"
  ) as HTMLElement;
  if (!container) return 24; // fallback
  const containerWidth = container.clientWidth;
  const containerHeight = container.clientHeight;
  const bookWidth = 133;
  const bookHeight = 201;
  const columns = Math.max(1, Math.floor(containerWidth / bookWidth));
  const rows = Math.max(1, Math.floor(containerHeight / bookHeight)) + 2;
  return columns * rows;
}

class BookList extends React.Component<BookListProps, BookListState> {
  private scrollContainer: React.RefObject<HTMLUListElement>;
  // Phones scroll the whole page (title, filters, books) rather than the
  // list alone, so the filters can stick under the app bar
  private scrollParent = React.createRef<HTMLDivElement>();
  private visibilityChangeHandler: ((event: Event) => void) | null = null;
  private resizeHandler: (() => void) | null = null;
  private readingFinishedHandler: ((config: any) => void) | null = null;

  constructor(props: BookListProps) {
    super(props);
    this.scrollContainer = React.createRef();
    this.state = {
      favoriteBooks: Object.keys(
        ConfigService.getAllListConfig("favoriteBooks")
      ).length,
      isHideShelfBook:
        ConfigService.getReaderConfig("isHideShelfBook") === "yes",
      displayedBooksCount: 24,
      isLoadingMore: false,
      fullBooksData: [], // 存储从数据库加载的完整书籍数据
      cardScale: parseFloat(ConfigService.getReaderConfig("cardScale") || "1"),
      readingStatusFilter: "",
    };
  }
  UNSAFE_componentWillMount() {
    this.props.handleFetchBooks();
  }

  async componentDidMount() {
    if (!this.props.books || !this.props.books[0]) {
      return <Redirect to="manager/empty" />;
    }
    this.setState({
      displayedBooksCount: getBookCountPerPage(),
    });

    // 保存 resize 监听器引用（节流，避免拖拽窗口时频繁触发）
    this.resizeHandler = throttle(() => {
      //recount the book count per page when the window is resized
      this.props.handleFetchBooks();
    });
    window.addEventListener("resize", this.resizeHandler);

    // 设置滚动监听器
    this.setupScrollListener();

    // 保存 visibilitychange 监听器引用
    this.visibilityChangeHandler = async (event) => {
      if (document.visibilityState === "visible" && !isElectron) {
        await this.handleFinishReading();
      }
    };
    document.addEventListener("visibilitychange", this.visibilityChangeHandler);

    if (isElectron) {
      const ipcRenderer = window.electronAPI;
      this.readingFinishedHandler = async (config: any) => {
        this.handleFinishReading();
      };
      ipcRenderer.on("reading-finished", this.readingFinishedHandler);
    }

    // 初始加载完整的书籍数据
    await this.loadFullBooksData();
  }

  componentWillUnmount() {
    // 清理滚动监听器
    this.cleanupScrollListener();

    // 清理 resize 监听器
    if (this.resizeHandler) {
      window.removeEventListener("resize", this.resizeHandler);
      this.resizeHandler = null;
    }

    // 清理 visibilitychange 监听器
    if (this.visibilityChangeHandler) {
      document.removeEventListener(
        "visibilitychange",
        this.visibilityChangeHandler
      );
      this.visibilityChangeHandler = null;
    }

    // 清理 IPC 监听器（只移除自身，避免误删 Header 等其他组件的监听器）
    if (isElectron && this.readingFinishedHandler) {
      const ipcRenderer = window.electronAPI;
      ipcRenderer.removeListener(
        "reading-finished",
        this.readingFinishedHandler
      );
      this.readingFinishedHandler = null;
    }
  }

  componentDidUpdate(prevProps: BookListProps, prevState: BookListState) {
    // 当书籍列表更新时，重置显示数量
    if (
      prevProps.books !== this.props.books ||
      prevProps.notebookKeys !== this.props.notebookKeys ||
      prevProps.searchResults !== this.props.searchResults ||
      prevProps.isSearch !== this.props.isSearch ||
      prevProps.mode !== this.props.mode ||
      prevProps.shelfTitle !== this.props.shelfTitle
    ) {
      this.setState({
        displayedBooksCount: getBookCountPerPage(),
        isLoadingMore: false,
      });
      this.props.handleLoadMore(false);
      // 滚动到顶部
      const scroller = this.getScroller();
      if (scroller) {
        scroller.scrollTop = 0;
      }
      // 重新加载完整的书籍数据
      this.loadFullBooksData();
    }
    // 阅读状态筛选变化时，重新加载完整书籍数据
    if (prevState.readingStatusFilter !== this.state.readingStatusFilter) {
      this.loadFullBooksData();
    }
  }

  // 从数据库加载完整的书籍数据
  loadFullBooksData = async () => {
    const { books } = this.handleBooks();
    const displayedBooks = books.slice(0, this.state.displayedBooksCount);

    const fullBooksData: Book[] = [];
    for (let i = 0; i < displayedBooks.length; i++) {
      const book = await DatabaseService.getRecord(
        displayedBooks[i].key,
        "books"
      );
      if (book) {
        fullBooksData.push(book);
      }
    }

    this.setState({ fullBooksData }, () => {
      // Only once the library's books have loaded, not on an early pass
      if (this.props.books !== null) signalAppReady();
    });
  };
  handleFinishReading = async () => {
    const scroller = this.getScroller();
    if (!scroller) return;
    if (scroller.scrollTop > 100) {
      //ignore if the scroll is not at top
    } else {
      this.props.handleFetchBooks();
    }
  };

  getScroller = (): HTMLElement | null =>
    isCompact() ? this.scrollParent.current : this.scrollContainer.current;

  setupScrollListener = () => {
    const scrollContainer = this.getScroller();
    if (scrollContainer) {
      scrollContainer.addEventListener("scroll", this.handleScroll);
    }
  };

  cleanupScrollListener = () => {
    const scrollContainer = this.getScroller();
    if (scrollContainer) {
      scrollContainer.removeEventListener("scroll", this.handleScroll);
    }
  };

  handleScroll = () => {
    const scrollContainer = this.getScroller();
    if (!scrollContainer || this.state.isLoadingMore) return;

    const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
    // 当滚动到底部附近时触发加载更多
    if (scrollTop + clientHeight >= scrollHeight - 300) {
      this.loadMoreBooks();
    }
  };

  loadMoreBooks = () => {
    const { books } = this.handleBooks();
    const { displayedBooksCount } = this.state;

    if (displayedBooksCount >= books.length) {
      return; // 已经显示所有图书
    }

    this.setState({ isLoadingMore: true });
    this.props.handleLoadMore(true);
    // 异步加载更多书籍数据
    setTimeout(async () => {
      const newDisplayedBooksCount = Math.min(
        displayedBooksCount + getBookCountPerPage(),
        books.length
      );

      // 加载新增的书籍数据
      const newBooks = books.slice(displayedBooksCount, newDisplayedBooksCount);
      const newFullBooksData: Book[] = [];
      for (let i = 0; i < newBooks.length; i++) {
        const book = await DatabaseService.getRecord(newBooks[i].key, "books");
        if (book) {
          newFullBooksData.push(book);
        }
      }

      this.setState({
        displayedBooksCount: newDisplayedBooksCount,
        isLoadingMore: false,
        fullBooksData: [...this.state.fullBooksData, ...newFullBooksData],
      });
    }, 100);
  };

  handleKeyFilter = (items: any[], arr: string[]) => {
    let itemArr: any[] = [];
    arr.forEach((item) => {
      items.forEach((subItem: any) => {
        if (subItem.key === item) {
          itemArr.push(subItem);
        }
      });
    });
    return itemArr;
  };

  handleShelf(items: any, shelfTitle: string) {
    if (!shelfTitle) return items;
    let currentShelfTitle = shelfTitle;
    let currentShelfList = ConfigService.getMapConfig(
      currentShelfTitle,
      "shelfList"
    );
    let shelfItems = items.filter((item: { key: number }) => {
      return currentShelfList.indexOf(item.key) > -1;
    });
    return shelfItems;
  }

  //get the searched books according to the index
  handleIndexFilter = (items: any, arr: number[]) => {
    let itemArr: any[] = [];
    arr.forEach((item) => {
      items[item] && itemArr.push(items[item]);
    });
    return itemArr;
  };
  handleFilterShelfBook = (items: BookModel[]) => {
    return items.filter((item) => {
      return (
        ConfigService.getFromAllMapConfig(item.key, "shelfList").length === 0
      );
    });
  };
  handleCardScaleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const scale = parseFloat(e.target.value);
    this.setState({ cardScale: scale });
    ConfigService.setReaderConfig("cardScale", String(scale));
  };

  filterBooksByReadingStatus = (books: Book[], status: string): Book[] => {
    if (!status) return books;
    if (status === "notebook") return this.filterNotebooks(books);
    return books.filter((book) => {
      const record = ConfigService.getObjectConfig(
        book.key,
        "recordLocation",
        {}
      );
      const percentage: string =
        record && record.percentage ? record.percentage : "";
      if (status === "unread") {
        return !percentage || percentage === "0";
      } else if (status === "reading") {
        return percentage && percentage !== "0" && percentage !== "1";
      } else if (status === "finished") {
        return percentage === "1";
      }
      return true;
    });
  };

  filterNotebooks = (books: Book[]) => {
    const keys = new Set(this.props.notebookKeys);
    return books.filter((book) => keys.has(book.key));
  };

  renderBookList = (books: Book[], bookMode: string) => {
    // Nothing in this view at all; a filter that matches nothing shows its
    // own message instead
    if (
      books.length === 0 &&
      !this.props.isSearch &&
      this.state.readingStatusFilter === ""
    ) {
      return <Redirect to="/manager/empty" />;
    }
    if (bookMode !== currentBookMode) {
      currentBookMode = bookMode;
    }

    // 使用状态中已加载的完整书籍数据，并按当前过滤后的 books 顺序/范围进行裁剪
    const filteredKeys = new Set(books.map((b) => b.key));
    const displayedBooks = this.props.isSearch
      ? books
      : this.state.fullBooksData.filter((b) => filteredKeys.has(b.key));

    return displayedBooks.map((item: BookModel, index: number) => {
      return this.props.viewMode === "list" ? (
        <BookListItem
          key={index}
          {...({
            book: item,
            isSelected: this.props.selectedBooks.indexOf(item.key) > -1,
            allBooks: displayedBooks,
            bookIndex: index,
          } as any)}
        />
      ) : this.props.viewMode === "card" ? (
        <BookCardItem
          key={index}
          {...({
            book: item,
            cardScale: this.state.cardScale,
            isSelected: this.props.selectedBooks.indexOf(item.key) > -1,
            allBooks: displayedBooks,
            bookIndex: index,
          } as any)}
        />
      ) : (
        <BookCoverItem
          key={index}
          {...({
            book: item,
            isSelected: this.props.selectedBooks.indexOf(item.key) > -1,
            allBooks: displayedBooks,
            bookIndex: index,
          } as any)}
        />
      );
    });
  };
  handleBooks = () => {
    let bookMode = this.props.isSearch
      ? "search"
      : this.props.shelfTitle
        ? "shelf"
        : this.props.mode === "favorite"
          ? "favorite"
          : this.props.mode === "notebook"
            ? "notebook"
          : this.state.isHideShelfBook
            ? "hide"
            : "home";
    let books =
      bookMode === "search"
        ? this.props.searchResults
        : bookMode === "shelf"
          ? this.handleShelf(this.props.books, this.props.shelfTitle)
          : bookMode === "favorite"
            ? this.handleKeyFilter(
                this.props.books,
                ConfigService.getAllListConfig("favoriteBooks")
              )
            : bookMode === "notebook"
              ? this.filterNotebooks(this.props.books)
            : bookMode === "hide"
              ? this.handleFilterShelfBook(this.props.books)
              : this.props.books;
    if (this.state.readingStatusFilter) {
      books = this.filterBooksByReadingStatus(
        books,
        this.state.readingStatusFilter
      );
    }
    const topBookKeys: string[] = ConfigService.getAllListConfig("topBooks");
    if (topBookKeys.length > 0) {
      const topSet = new Set(topBookKeys);
      const topBooks = [...topBookKeys]
        .map((key) => books.find((b) => b.key === key))
        .filter(Boolean) as Book[];
      const restBooks = books.filter((b) => !topSet.has(b.key));
      books = [...topBooks, ...restBooks];
    }
    return {
      books,
      bookMode,
    };
  };

  // The reading status as chips (phones; wide windows use the select)
  renderChips = () => (
    <div className="book-list-chips" role="radiogroup">
      {[
        ["", "All"],
        // Notebooks have their own place in the sidebar; on phones that's
        // behind the menu, so they're one tap away here too
        ...(this.props.mode === "home" && this.props.notebookKeys.length
          ? [["notebook", "Notebooks"]]
          : []),
        ["reading", "CurrentlyReading"],
        ["unread", "Unread"],
        ["finished", "Finished"],
      ].map(([value, label]) => (
        <button
          type="button"
          key={value}
          role="radio"
          aria-checked={this.state.readingStatusFilter === value}
          className={
            "book-list-chip" +
            (this.state.readingStatusFilter === value ? " is-active" : "")
          }
          onClick={() => this.setState({ readingStatusFilter: value })}
        >
          {this.props.t(label)}
        </button>
      ))}
    </div>
  );

  countLabel = (count: number) => {
    const isNotebooks = this.props.mode === "notebook";
    if (count === 1) {
      return this.props.t(isNotebooks ? "1 notebook" : "1 book");
    }
    return this.props.t(
      isNotebooks ? "{{count}} notebooks" : "{{count}} books",
      { count }
    );
  };

  // Phones: a large title over the books, greeting by the time of day
  renderHero = (count: number) => {
    const hour = new Date().getHours();
    const greeting =
      hour < 5 || hour >= 18
        ? "Good evening"
        : hour < 12
          ? "Good morning"
          : "Good afternoon";
    const title =
      this.props.mode === "favorite"
        ? this.props.t("Favorites")
        : this.props.mode === "notebook"
          ? this.props.t("Notebooks")
          : this.props.mode === "shelf" && this.props.shelfTitle
            ? this.props.shelfTitle
            : this.props.t("Library");
    return (
      <header className="library-hero">
        <span className="library-hero-glow" aria-hidden="true" />
        <p className="library-hero-greeting">{this.props.t(greeting)}</p>
        <h1 className="library-hero-title">{title}</h1>
        <p className="library-hero-meta">
          {this.countLabel(count)}
        </p>
        {this.props.mode === "notebook" && <NotebookActions />}
      </header>
    );
  };

  render() {
    // Still loading: the empty-library page would flash before the books
    if (this.props.books === null) return null;
    if (
      (this.state.favoriteBooks === 0 && this.props.mode === "favorite") ||
      !this.props.books[0]
    ) {
      return <Redirect to="/manager/empty" />;
    }
    const { books, bookMode } = this.handleBooks();
    return (
      <>
        <div
          className="book-list-header"
          style={
            this.props.isCollapsed
              ? { width: "calc(100% - 70px)", left: "70px" }
              : {}
          }
        >
          <SelectBook />

          <div
            style={this.props.isSelectBook ? { display: "none" } : {}}
            className="book-list-header-right"
          >
            {this.props.viewMode === "card" && (
              <input
                type="range"
                min="0.6"
                max="2"
                step="0.05"
                value={this.state.cardScale}
                onChange={this.handleCardScaleChange}
                className="book-card-scale-slider"
                title="Adjust cover size"
              />
            )}
            {!isCompact() && this.renderChips()}
            <div className="book-list-total-page">
              <Trans i18nKey="Total books" count={books.length}>
                {"Total " + books.length + " books"}
              </Trans>
            </div>
            <select
              className="lang-setting-dropdown"
              value={this.state.readingStatusFilter}
              onChange={(e) => {
                this.setState({ readingStatusFilter: e.target.value });
              }}
              style={{ marginRight: "10px", width: "70px", borderWidth: "0px" }}
            >
              <option value="" className="lang-setting-option">
                {this.props.t("All")}
              </option>
              <option value="unread" className="lang-setting-option">
                {this.props.t("Unread")}
              </option>
              <option value="reading" className="lang-setting-option">
                {this.props.t("CurrentlyReading")}
              </option>
              <option value="finished" className="lang-setting-option">
                {this.props.t("Finished")}
              </option>
            </select>
            <ViewMode />
          </div>
        </div>
        <div
          className="book-list-container-parent"
          ref={this.scrollParent}
          style={
            this.props.isCollapsed
              ? { width: "calc(100vw - 70px)", left: "70px" }
              : {}
          }
        >
          <div className="book-list-container">
            {isCompact() &&
              !this.props.isSearch &&
              !this.props.isSelectBook &&
              // The whole view, not what the filter leaves
              this.renderHero(
                this.props.mode === "home" ? this.props.books.length : books.length
              )}
            {isCompact() &&
              this.props.mode === "home" &&
              !this.props.isSearch &&
              !this.props.isSelectBook &&
              this.state.readingStatusFilter === "" && (
                <ContinueReading {...({ books } as any)} />
              )}
            {isCompact() && !this.props.isSelectBook && (
              <div className="library-filter-bar">
                {this.renderChips()}
                <ViewMode />
              </div>
            )}
            {!isCompact() && bookMode === "notebook" && (
              <header className="notebook-list-head">
                <div>
                  <h1>{this.props.t("Notebooks")}</h1>
                  <p>{this.countLabel(books.length)}</p>
                </div>
                <NotebookActions />
              </header>
            )}
            <ul
              className={"book-list-item-box view-" + this.props.viewMode}
              ref={this.scrollContainer}
              style={
                { "--card-scale": this.state.cardScale } as React.CSSProperties
              }
            >
              {this.renderBookList(books, bookMode)}
            </ul>
            {books.length === 0 && (
              <div className="book-list-empty">
                <EmptyArt mode="search" />
                <p className="book-list-empty-title">
                  {this.props.t("No books found")}
                </p>
                <p className="book-list-empty-sub">
                  {this.props.t("Try another search or filter")}
                </p>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }
}

export default withRouter(BookList as any);
