export function paretoFrontier(points, xDirection, yDirection) {
  const xSign = xDirection === "asc" ? -1 : 1;
  const ySign = yDirection === "asc" ? -1 : 1;
  return points.filter((point) => !points.some((other) => {
    const dx = (other.x - point.x) * xSign;
    const dy = (other.y - point.y) * ySign;
    return dx >= 0 && dy >= 0 && (dx > 0 || dy > 0);
  })).sort((first, second) => first.x - second.x);
}

function axisScale(values) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const target = (high - low || 0.1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find((multiple) => multiple * magnitude >= target) * magnitude;
  const min = Math.floor(low / step - 0.25) * step;
  const max = Math.ceil(high / step + 0.25) * step;
  const count = Math.round((max - min) / step);
  return {
    position: (value) => (value - min) / (max - min),
    ticks: Array.from({ length: count + 1 }, (_, index) =>
      (min + index * step).toFixed(Math.max(0, -Math.floor(Math.log10(step))))),
  };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tickLabels(scale, axis) {
  const ticks = element("div", `pareto-ticks pareto-ticks-${axis}`);
  ticks.setAttribute("aria-hidden", "true");
  for (const [index, value] of scale.ticks.entries()) {
    const tick = element("span", "", value);
    tick.style.setProperty("--tick", `${100 * index / (scale.ticks.length - 1)}%`);
    ticks.append(tick);
  }
  return ticks;
}

export function renderPareto(container, points, options) {
  if (!points.length) {
    container.replaceChildren(element("p", "pareto-empty", options.empty));
    return;
  }

  const frontier = paretoFrontier(points, options.xDirection, options.yDirection);
  const x = axisScale(points.flatMap((point) => [point.x - point.xError, point.x + point.xError]));
  const y = axisScale(points.map((point) => point.y));
  const chart = element("div", "pareto-grid");
  const plot = element("div", "pareto-points");
  const canvas = element("canvas", "pareto-lines");
  canvas.setAttribute("aria-hidden", "true");
  plot.append(canvas);
  chart.append(element("p", "pareto-axis-y", options.yLabel), tickLabels(y, "y"),
    plot, tickLabels(x, "x"), element("p", "pareto-axis-x", options.xLabel));
  container.replaceChildren(chart);
  const tooltip = element("div", "plot-tooltip");
  tooltip.hidden = true;
  tooltip.setAttribute("aria-hidden", "true");
  plot.append(tooltip);

  const legend = element("div", "result-legend");
  legend.setAttribute("role", "group");
  legend.setAttribute("aria-label", options.legend);
  legend.append(element("strong", "legend-title", options.legend));
  container.append(legend);
  let selectedControls = [];
  for (const point of [...points].sort((first, second) => first.name.localeCompare(second.name))) {
    const button = element("button", "pareto-point");
    button.type = "button";
    button.setAttribute("aria-label", [point.legendLabel, ...point.readings].join(", "));
    button.style.left = `${100 * x.position(point.x)}%`;
    button.style.bottom = `${100 * y.position(point.y)}%`;
    const key = element("button", "legend-entry", point.legendLabel);
    key.type = "button";
    legend.append(key);
    const controls = [button, key];
    const selected = point.result === options.selected;
    if (selected) selectedControls = controls;
    function select() {
      for (const previous of selectedControls) previous.setAttribute("aria-pressed", "false");
      for (const current of controls) current.setAttribute("aria-pressed", "true");
      selectedControls = controls;
      options.onSelect(point.result);
    }

    function showTooltip() {
      select();
      tooltip.replaceChildren(element("strong", "", point.legendLabel),
        ...point.readings.map((reading) => element("span", "", reading)));
      tooltip.hidden = false;
      const px = plot.clientWidth * x.position(point.x);
      const py = plot.clientHeight * (1 - y.position(point.y));
      tooltip.style.left = `${Math.max(0, Math.min(px - tooltip.offsetWidth / 2, plot.clientWidth - tooltip.offsetWidth))}px`;
      tooltip.style.top = `${py > tooltip.offsetHeight + 14 ? py - tooltip.offsetHeight - 14 : py + 14}px`;
    }

    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") showTooltip();
    });
    button.addEventListener("focus", showTooltip);
    for (const event of ["pointerleave", "blur"]) {
      button.addEventListener(event, () => { tooltip.hidden = true; });
    }
    button.addEventListener("keydown", (event) => {
      if (event.key === "Escape") tooltip.hidden = true;
    });
    for (const control of controls) {
      control.style.setProperty("--result-color", point.color ?? "#086345");
      control.setAttribute("aria-controls", "pareto-detail");
      control.setAttribute("aria-pressed", String(selected));
      control.addEventListener("click", select);
    }
    plot.append(button);
  }

  function draw() {
    const { width, height } = plot.getBoundingClientRect();
    if (!width || !height) return;
    const resolution = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * resolution);
    canvas.height = Math.round(height * resolution);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.scale(canvas.width / width, canvas.height / height);
    const plotX = (point) => width * x.position(point);
    const plotY = (point) => height * (1 - y.position(point));

    function segment(x1, y1, x2, y2) {
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
    }

    context.strokeStyle = "#dce6df";
    context.lineWidth = 1;
    context.beginPath();
    for (let index = 1; index < x.ticks.length - 1; index += 1) {
      const px = width * index / (x.ticks.length - 1);
      segment(px, 0, px, height);
    }
    for (let index = 1; index < y.ticks.length - 1; index += 1) {
      const py = height * index / (y.ticks.length - 1);
      segment(0, py, width, py);
    }
    context.stroke();

    if (frontier.length > 1) {
      context.strokeStyle = "#086345";
      context.lineWidth = 2;
      context.setLineDash([5, 4]);
      context.beginPath();
      context.moveTo(plotX(frontier[0].x), plotY(frontier[0].y));
      for (const point of frontier.slice(1)) context.lineTo(plotX(point.x), plotY(point.y));
      context.stroke();
      context.setLineDash([]);
    }

    context.strokeStyle = "#50645b";
    context.lineWidth = 1.5;
    context.beginPath();
    for (const point of points) {
      if (point.xError <= 0) continue;
      const left = plotX(point.x - point.xError);
      const right = plotX(point.x + point.xError);
      const py = plotY(point.y);
      segment(left, py, right, py);
      segment(left, py - 4, left, py + 4);
      segment(right, py - 4, right, py + 4);
    }
    context.stroke();
  }

  const observer = new ResizeObserver(draw);
  observer.observe(plot);
  return () => observer.disconnect();
}
