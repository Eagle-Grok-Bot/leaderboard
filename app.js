const status = document.querySelector("#status");
const leaderboard = document.querySelector("#leaderboard");
const navigation = document.querySelector("#boards");
const columns = document.querySelector("#columns");
const scores = document.querySelector("#scores");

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

function showBoard(board) {
  document.querySelector("#board-title").textContent = board.title;
  document.querySelector("#board-context").textContent = board.context;
  document.querySelector("#methodology").textContent = board.methodology;
  const report = document.querySelector("#report");
  report.hidden = !board.report;
  if (board.report) report.href = board.report;

  const primary = board.metrics.find((metric) => metric.id === board.primaryMetric);
  const compareRank = compareBy(primary, primary.direction);
  const ranked = [...board.results].sort(compareRank);
  const ranks = new Map();
  ranked.forEach((result, index) => {
    const previous = ranked[index - 1];
    const rank = previous && compareRank(previous, result) === 0 ? ranks.get(previous) : index + 1;
    ranks.set(result, rank);
  });

  let sortMetric = primary;
  let sortDirection = primary.direction;
  const headers = new Map();
  const rankHeader = element("th", "rank", "排名");
  const nameHeader = element("th", "", board.entryLabel);
  rankHeader.scope = nameHeader.scope = "col";
  columns.replaceChildren(rankHeader, nameHeader);

  function renderRows() {
    for (const [metric, header] of headers) {
      if (metric === sortMetric) {
        header.setAttribute("aria-sort", sortDirection === "asc" ? "ascending" : "descending");
      } else {
        header.removeAttribute("aria-sort");
      }
    }
    scores.replaceChildren();
    const sorted = [...ranked].sort(compareBy(sortMetric, sortDirection));
    for (const [index, result] of sorted.entries()) {
      const row = element("tr", "score-row");
      const rank = ranks.get(result);
      row.append(element("td", rank === 1 ? "rank first" : "rank", rank));

      const name = element("th", "entry");
      name.scope = "row";
      const detailId = `detail-${index}`;
      const detail = element("tr", "detail-row");
      detail.id = detailId;
      detail.hidden = true;
      const detailCell = element("td", "", result.detail);
      detailCell.colSpan = board.metrics.length + 2;
      detail.append(detailCell);

      if (result.detail) {
        const button = element("button", "entry-name", result.name);
        button.type = "button";
        button.setAttribute("aria-controls", detailId);
        button.setAttribute("aria-expanded", "false");
        button.addEventListener("click", () => {
          detail.hidden = !detail.hidden;
          button.setAttribute("aria-expanded", String(!detail.hidden));
        });
        name.append(button);
      } else {
        name.append(element("span", "entry-name", result.name));
      }
      if (result.subtitle) name.append(element("span", "entry-subtitle", result.subtitle));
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
      const cell = element("td", "empty", "暂无评测结果。");
      cell.colSpan = board.metrics.length + 2;
      row.append(cell);
      scores.append(row);
    }
  }

  for (const metric of board.metrics) {
    const header = element("th", "metric");
    header.scope = "col";
    const button = element("button", "sort", metric.label);
    button.type = "button";
    button.addEventListener("click", () => {
      sortDirection = sortMetric === metric ? (sortDirection === "asc" ? "desc" : "asc") : metric.direction;
      sortMetric = metric;
      renderRows();
    });
    header.append(button);
    columns.append(header);
    headers.set(metric, header);
  }
  renderRows();
}

async function load() {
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

    function selectBoard() {
      const id = location.hash.slice(1);
      const board = data.boards.find((candidate) => candidate.id === id) ?? data.boards[0];
      for (const [key, link] of links) {
        if (key === board.id) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
      showBoard(board);
    }

    selectBoard();
    window.addEventListener("hashchange", selectBoard);
    status.hidden = true;
    leaderboard.hidden = false;
  } catch (error) {
    console.error("Unable to load leaderboard results", error);
    status.textContent = location.protocol === "file:"
      ? "请通过 HTTP 服务器打开此页面，以读取结果 JSON。"
      : "无法读取评测结果，请刷新页面重试。";
  }
}

load();
