import { renderPareto } from "./pareto.js";

const statusMessage = document.querySelector("#status");
const leaderboard = document.querySelector("#leaderboard");
const navigation = document.querySelector("#boards");
const columns = document.querySelector("#columns");
const scores = document.querySelector("#scores");
const table = document.querySelector("#result-table");
const pareto = document.querySelector("#pareto");
const languages = document.querySelector(".languages");
const preferenceKey = "leaderboard-language";

const copy = {
  zh: {
    locale: "zh-CN",
    heading: "评测榜单",
    description: "查看 AIMS 与 Muon Benchmark 的评分结果。",
    data: "结果 JSON",
    language: "语言",
    table: "评分结果，可横向滚动",
    report: "查看原始 PDF",
    snapshot: "结果快照",
    rank: "排名",
    empty: "暂无评测结果。",
    loading: "正在读取评测结果…",
    fileError: "请通过 HTTP 服务器打开此页面，以读取结果 JSON。",
    loadError: "无法读取评测结果，请刷新页面重试。",
    paretoTitle: "帕累托前沿",
    pointEstimates: "点估计前沿",
    paretoCaption: "两轴均越高越好。连线连接帕累托前沿上的点估计，横向误差条表示信号效率的蒙特卡洛标准误差（±1 SE）。",
    chooseMethod: "选择图中的方法，查看具体数值。",
  },
  en: {
    locale: "en",
    heading: "Benchmark Leaderboard",
    description: "View evaluation results from AIMS and Muon Benchmark.",
    data: "Results JSON",
    language: "Language",
    table: "Scores, scroll horizontally if needed",
    report: "View original PDF",
    snapshot: "Results snapshot",
    rank: "Rank",
    empty: "No evaluation results yet.",
    loading: "Loading evaluation results…",
    fileError: "Open this page through an HTTP server to load the results JSON.",
    loadError: "Unable to load evaluation results. Refresh to try again.",
    paretoTitle: "Pareto frontier",
    pointEstimates: "Point-estimate frontier",
    paretoCaption: "Higher is better on both axes. The line connects Pareto-optimal point estimates. Horizontal bars show ±1 Monte Carlo standard error for signal efficiency.",
    chooseMethod: "Select a method on the chart to see its values.",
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

function compareBy(metric, direction) {
  const sign = direction === "asc" ? 1 : -1;
  return (first, second) => sign * (first.values[metric.id] - second.values[metric.id]);
}

function showBoard(board, language) {
  document.querySelector("#board-title").textContent = localized(board, "title", language);
  document.querySelector("#board-context").textContent = localized(board, "context", language);
  document.querySelector("#methodology").textContent = localized(board, "methodology", language);
  const report = document.querySelector("#report");
  report.hidden = !board.report;
  if (board.report) report.href = board.report;
  table.hidden = Boolean(board.plot);
  pareto.hidden = !board.plot;
}

function showTable(board, language, view) {
  const primary = board.metrics.find((metric) => metric.id === board.primaryMetric);
  const compareRank = compareBy(primary, primary.direction);
  const ranked = [...board.results].sort(compareRank);
  const ranks = new Map();
  ranked.forEach((result, index) => {
    const previous = ranked[index - 1];
    const rank = previous && compareRank(previous, result) === 0 ? ranks.get(previous) : index + 1;
    ranks.set(result, rank);
  });

  view.sortMetric ??= primary;
  view.sortDirection ??= primary.direction;
  const headers = new Map();
  const rankHeader = element("th", "rank", copy[language].rank);
  const nameHeader = element("th", "", localized(board, "entryLabel", language));
  rankHeader.scope = nameHeader.scope = "col";
  columns.replaceChildren(rankHeader, nameHeader);

  function renderRows() {
    for (const [metric, header] of headers) {
      if (metric === view.sortMetric) {
        header.setAttribute("aria-sort", view.sortDirection === "asc" ? "ascending" : "descending");
      } else {
        header.removeAttribute("aria-sort");
      }
    }
    scores.replaceChildren();
    const sorted = [...ranked].sort(compareBy(view.sortMetric, view.sortDirection));
    for (const [index, result] of sorted.entries()) {
      const row = element("tr", "score-row");
      const rank = ranks.get(result);
      row.append(element("td", rank === 1 ? "rank first" : "rank", rank));

      const name = element("th", "entry");
      name.scope = "row";
      const detailId = `detail-${index}`;
      const detail = element("tr", "detail-row");
      detail.id = detailId;
      detail.hidden = !view.expanded.has(result);
      const detailCell = element("td", "", localized(result, "detail", language));
      detailCell.colSpan = board.metrics.length + 2;
      detail.append(detailCell);

      if (result.detail) {
        const button = element("button", "entry-name", result.name);
        button.type = "button";
        button.setAttribute("aria-controls", detailId);
        button.setAttribute("aria-expanded", String(!detail.hidden));
        button.addEventListener("click", () => {
          detail.hidden = !detail.hidden;
          if (detail.hidden) view.expanded.delete(result);
          else view.expanded.add(result);
          button.setAttribute("aria-expanded", String(!detail.hidden));
        });
        name.append(button);
      } else {
        name.append(element("span", "entry-name", result.name));
      }
      if (result.subtitle) name.append(element("span", "entry-subtitle", localized(result, "subtitle", language)));
      row.append(name);

      for (const metric of board.metrics) {
        const value = result.values[metric.id];
        const uncertainty = result.uncertainties?.[metric.id];
        const unit = metric.unit ?? "";
        const cell = element("td", "metric");
        const score = element("span", metric === primary ? "primary-score" : "", `${value.toFixed(metric.digits)}${unit}`);
        cell.append(score);
        if (Number.isFinite(uncertainty)) {
          cell.append(element("span", "uncertainty", ` ± ${uncertainty.toFixed(metric.uncertaintyDigits)}${unit}`));
        }
        row.append(cell);
      }
      scores.append(row);
      if (result.detail) scores.append(detail);
    }
    if (!sorted.length) {
      const row = element("tr");
      const cell = element("td", "empty", copy[language].empty);
      cell.colSpan = board.metrics.length + 2;
      row.append(cell);
      scores.append(row);
    }
  }

  for (const metric of board.metrics) {
    const header = element("th", "metric");
    header.scope = "col";
    const button = element("button", "sort", localized(metric, "label", language));
    button.type = "button";
    button.addEventListener("click", () => {
      view.sortDirection = view.sortMetric === metric
        ? (view.sortDirection === "asc" ? "desc" : "asc")
        : metric.direction;
      view.sortMetric = metric;
      renderRows();
    });
    header.append(button);
    columns.append(header);
    headers.set(metric, header);
  }
  renderRows();
}

function showPareto(board, language, view) {
  const text = copy[language];
  const x = board.metrics.find((metric) => metric.id === board.plot.x);
  const y = board.metrics.find((metric) => metric.id === board.plot.y);
  const xLabel = localized(x, "label", language);
  const yLabel = localized(y, "label", language);
  document.querySelector("#pareto-caption").textContent = text.paretoCaption;
  const detail = document.querySelector("#pareto-detail");

  function showDetail(result) {
    view.selected = result;
    if (!result) {
      detail.replaceChildren(element("p", "", text.chooseMethod));
      return;
    }
    const uncertainty = result.uncertainties?.[x.id];
    const signal = `${result.values[x.id].toFixed(6)}${x.unit}`;
    const error = Number.isFinite(uncertainty)
      ? ` ± ${uncertainty.toFixed(x.uncertaintyDigits)}${x.unit}`
      : "";
    const spn = `${result.values[y.id].toFixed(y.digits)}${y.unit}`;
    detail.replaceChildren(
      element("strong", "", result.name),
      element("p", "pareto-values", `${xLabel} ${signal}${error} · ${yLabel} ${spn}`),
      element("p", "", localized(result, "detail", language)),
    );
  }

  showDetail(view.selected);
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

async function load() {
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
    const response = await fetch("./data/results.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const updated = document.querySelector("#updated");
    updated.dateTime = updated.textContent = data.updated;

    const links = new Map(data.boards.map((board) => {
      const link = element("a", "board-link", board.label);
      link.href = `#${board.id}`;
      navigation.append(link);
      return [board.id, link];
    }));

    let activeBoard;
    let view;
    let stopPlot;
    selectBoard = () => {
      const id = location.hash.slice(1);
      const board = data.boards.find((candidate) => candidate.id === id) ?? data.boards[0];
      if (id && id !== board.id) history.replaceState(history.state, "", `#${board.id}`);
      for (const [key, link] of links) {
        if (key === board.id) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
      if (board !== activeBoard) view = { expanded: new Set() };
      stopPlot?.();
      showBoard(board, language);
      if (board.plot) {
        columns.replaceChildren();
        scores.replaceChildren();
        stopPlot = showPareto(board, language, view);
      } else {
        stopPlot = undefined;
        showTable(board, language, view);
      }
      activeBoard = board;
    };

    selectBoard();
    window.addEventListener("hashchange", selectBoard);
    statusMessage.hidden = true;
    leaderboard.hidden = false;
  } catch (error) {
    console.error("Unable to load leaderboard results", error);
    statusKey = location.protocol === "file:" ? "fileError" : "loadError";
    statusMessage.textContent = copy[language][statusKey];
  }
}

load();
