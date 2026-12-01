import { renderPareto } from "./pareto.js?v=2";

const statusMessage = document.querySelector("#status");
const leaderboard = document.querySelector("#leaderboard");
const navigation = document.querySelector("#boards");
const languages = document.querySelector(".languages");
const preferenceKey = "leaderboard-language";

const copy = {
  zh: {
    locale: "zh-CN",
    chinese: "中文",
    english: "英文（English）",
    heading: "评测榜单",
    description: "查看 AIMS 与缪子重建评测的评分结果。",
    data: "结果 JSON",
    language: "语言",
    projects: "评测项目",
    report: "查看原始 PDF",
    snapshot: "结果快照",
    empty: "暂无评测结果。",
    loading: "正在读取评测结果…",
    fileError: "请通过 HTTP 服务器打开此页面，以读取结果 JSON。",
    loadError: "无法读取评测结果，请刷新页面重试。",
    paretoTitle: "帕累托前沿",
    pointEstimates: "点估计前沿",
    paretoCaption: "两轴均越高越好。虚线连接帕累托前沿上的点。",
    singlePoint: "当前只有一个结果，帕累托前沿由这个点构成。两轴均越高越好。",
    errorBars: "横向误差条表示信号效率的蒙特卡洛标准误差（±1 SE）。",
  },
  en: {
    locale: "en",
    chinese: "Chinese (中文)",
    english: "English",
    heading: "Benchmark Leaderboard",
    description: "View evaluation results from AIMS and Muon Benchmark.",
    data: "Results JSON",
    language: "Language",
    projects: "Evaluation projects",
    report: "View original PDF",
    snapshot: "Results snapshot",
    empty: "No evaluation results yet.",
    loading: "Loading evaluation results…",
    fileError: "Open this page through an HTTP server to load the results JSON.",
    loadError: "Unable to load evaluation results. Refresh to try again.",
    paretoTitle: "Pareto frontier",
    pointEstimates: "Point-estimate frontier",
    paretoCaption: "Higher is better on both axes. The dashed line connects Pareto-optimal points.",
    singlePoint: "The only evaluated result forms a one-point Pareto frontier. Higher is better on both axes.",
    errorBars: "Horizontal bars show ±1 Monte Carlo standard error for signal efficiency.",
  },
};

function preferredLanguage() {
  try {
    return window.localStorage.getItem(preferenceKey) === "en" ? "en" : "zh";
  } catch {
    return "zh";
  }
}

function localized(item, field, language) {
  return item[language]?.[field] ?? item[field];
}

function translatePage(language, statusKey) {
  const text = copy[language];
  document.documentElement.lang = text.locale;
  document.title = text.heading;
  document.querySelector('meta[name="description"]').content = text.description;
  for (const node of document.querySelectorAll("[data-text]")) {
    node.textContent = text[node.dataset.text];
  }
  for (const node of document.querySelectorAll("[data-label]")) {
    node.setAttribute("aria-label", text[node.dataset.label]);
  }
  for (const button of languages.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.language === language));
  }
  statusMessage.textContent = text[statusKey];
}

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

function showBoard(board, language) {
  document.querySelector("#board-title").textContent = localized(board, "title", language);
  document.querySelector("#board-context").textContent = localized(board, "context", language);
  document.querySelector("#methodology").textContent = localized(board, "methodology", language);
  const report = document.querySelector("#report");
  report.hidden = !board.report;
  if (board.report) report.href = board.report;
}

function showPareto(board, language, view) {
  const text = copy[language];
  const x = board.metrics.find((metric) => metric.id === board.plot.x);
  const y = board.metrics.find((metric) => metric.id === board.plot.y);
  const xLabel = localized(x, "label", language);
  const yLabel = localized(y, "label", language);
  const hasErrors = board.results.some((result) => result.uncertainties?.[x.id] > 0);
  const caption = board.results.length === 1 ? text.singlePoint : text.paretoCaption;
  document.querySelector("#pareto-caption").textContent = hasErrors ? caption + " " + text.errorBars : caption;
  document.querySelector(".pareto-key").hidden = board.results.length < 2;
  const detail = document.querySelector("#pareto-detail");

  function showDetail(result) {
    view.selected = result;
    if (!result) {
      detail.replaceChildren();
      return;
    }
    const uncertainty = result.uncertainties?.[x.id];
    const signal = `${result.values[x.id].toFixed(Number.isFinite(uncertainty) ? 6 : x.digits)}${x.unit}`;
    const error = Number.isFinite(uncertainty)
      ? ` ± ${uncertainty.toFixed(x.uncertaintyDigits)}${x.unit}`
      : "";
    const spn = `${result.values[y.id].toFixed(y.digits)}${y.unit}`;
    detail.replaceChildren(
      element("strong", "", result.name),
      ...(result.subtitle ? [element("p", "", localized(result, "subtitle", language))] : []),
      element("p", "pareto-values", `${xLabel} ${signal}${error} · ${yLabel} ${spn}`),
      element("p", "", localized(result, "detail", language)),
    );
  }

  showDetail(view.selected ?? board.results[0]);
  const points = board.results.map((result) => ({
    name: result.name,
    x: result.values[x.id],
    y: result.values[y.id],
    xError: result.uncertainties?.[x.id] ?? 0,
    result,
  }));
  return renderPareto(document.querySelector("#pareto-plot"), points, {
    xLabel: `${xLabel} (${x.unit})`,
    yLabel: `${yLabel} (${y.unit})`,
    xDirection: x.direction,
    yDirection: y.direction,
    selected: view.selected,
    onSelect: showDetail,
    empty: text.empty,
  });
}

function useCanonicalUrl() {
  if (location.hash !== "#aims-spn") history.replaceState(history.state, "", "#aims-spn");
}

async function load() {
  useCanonicalUrl();
  window.addEventListener("hashchange", useCanonicalUrl);
  let language = preferredLanguage();
  let statusKey = "loading";
  let selectBoard;
  translatePage(language, statusKey);
  statusMessage.hidden = false;
  languages.hidden = false;
  for (const button of languages.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      language = button.dataset.language;
      try {
        window.localStorage.setItem(preferenceKey, language);
      } catch {
        // The current page can still switch language when storage is unavailable.
      }
      translatePage(language, statusKey);
      selectBoard?.();
    });
  }

  try {
    const response = await fetch("./data/results.json?v=2", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const updated = document.querySelector("#updated");
    updated.dateTime = data.updated;
    let activeBoard = data.boards.find((board) => board.id === "aims-spn");
    let view = {};
    let stopPlot;
    const buttons = data.boards.map((board) => {
      const button = element("button", "board-link");
      button.type = "button";
      button.addEventListener("click", () => {
        if (activeBoard === board) return;
        activeBoard = board;
        view = {};
        selectBoard();
      });
      navigation.append(button);
      return { board, button };
    });
    selectBoard = () => {
      for (const { board, button } of buttons) {
        button.textContent = localized(board, "label", language);
        button.setAttribute("aria-pressed", String(board === activeBoard));
      }
      updated.textContent = new Intl.DateTimeFormat(copy[language].locale, {
        dateStyle: "long", timeZone: "UTC",
      }).format(new Date(data.updated + "T00:00:00Z"));
      stopPlot?.();
      showBoard(activeBoard, language);
      stopPlot = showPareto(activeBoard, language, view);
    };
    selectBoard();
    statusMessage.hidden = true;
    leaderboard.hidden = false;
  } catch (error) {
    console.error("Unable to load leaderboard results", error);
    statusKey = location.protocol === "file:" ? "fileError" : "loadError";
    statusMessage.textContent = copy[language][statusKey];
  }
}

load();
