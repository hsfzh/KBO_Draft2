const DATA_URL = "./assets/data/draft-data.json";

const METRICS = {
  era: {
    key: "era",
    title: "평균자책점과 지명 순번",
    axis: "평균자책점 (점)",
    label: "평균자책점",
    explanation: "평균자책점은 낮을수록 좋습니다.",
    format: (value) => Number(value).toFixed(2),
  },
  strikeoutRate: {
    key: "strikeoutRate",
    title: "탈삼진율과 지명 순번",
    axis: "탈삼진율 (상대 타자 대비 %)",
    label: "탈삼진율",
    explanation: "상대 타자 중 탈삼진 비율입니다. 높을수록 좋습니다.",
    format: (value) => `${Number(value).toFixed(1)}%`,
  },
  walkRate: {
    key: "walkRate",
    title: "볼넷률과 지명 순번",
    axis: "볼넷률 (상대 타자 대비 %)",
    label: "볼넷률",
    explanation: "상대 타자 중 볼넷 비율입니다. 낮을수록 좋습니다.",
    format: (value) => `${Number(value).toFixed(1)}%`,
  },
  whip: {
    key: "whip",
    title: "WHIP와 지명 순번",
    axis: "WHIP",
    label: "WHIP",
    explanation: "이닝당 출루 허용입니다. 낮을수록 좋습니다.",
    format: (value) => Number(value).toFixed(2),
  },
};

const state = {
  data: null,
  year: 2027,
  metric: "era",
  viewedByYear: { 2026: [], 2027: [] },
  currentByYear: { 2026: null, 2027: null },
};

const el = {
  yearButtons: [...document.querySelectorAll(".year-button")],
  metricButtons: [...document.querySelectorAll(".metric-button")],
  playerCard: document.querySelector("#player-card"),
  playerMonogram: document.querySelector("#player-monogram"),
  playerName: document.querySelector("#player-name"),
  playerSchool: document.querySelector("#player-school"),
  statGrid: document.querySelector("#stat-grid"),
  outcome: document.querySelector("#outcome"),
  outcomePick: document.querySelector("#outcome-pick"),
  outcomeTeam: document.querySelector("#outcome-team"),
  chartPeriod: document.querySelector("#chart-period"),
  chartTitle: document.querySelector("#chart-title"),
  sampleCount: document.querySelector("#sample-count"),
  chart: document.querySelector("#draft-chart"),
  relationSection: document.querySelector("#relation-section"),
  relationshipSummary: document.querySelector("#relationship-summary"),
  correlationSummary: document.querySelector("#correlation-summary"),
  metricExplanation: document.querySelector("#metric-explanation"),
  loadError: document.querySelector("#load-error"),
};

function currentYearData() {
  return state.data?.years.find((item) => item.year === state.year) ?? null;
}

function currentPlayer() {
  const id = state.currentByYear[state.year];
  return currentYearData()?.players.find((player) => player.id === id) ?? null;
}

function setHidden(element, hidden) {
  element.hidden = hidden;
}

function setPressed(buttons, selectedValue, attribute) {
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset[attribute] === String(selectedValue)));
  }
}

function statMarkup(label, value) {
  const item = document.createElement("div");
  item.className = "stat-item";
  const title = document.createElement("span");
  title.className = "stat-label";
  title.textContent = label;
  const amount = document.createElement("strong");
  amount.className = "stat-value";
  amount.textContent = String(value);
  item.append(title, amount);
  return item;
}

function renderYearControls() {
  setPressed(el.yearButtons, state.year, "year");
}

function renderPlayerCard() {
  const player = currentPlayer();
  setHidden(el.playerCard, !player);
  setHidden(el.outcome, !player);
  if (!player) return;

  el.playerName.textContent = player.name;
  el.playerSchool.textContent = player.school;
  el.playerMonogram.textContent = player.name.slice(0, 1);
  el.statGrid.replaceChildren(
    statMarkup("평균자책점", METRICS.era.format(player.era)),
    statMarkup("탈삼진율 · 상대 타자 대비", METRICS.strikeoutRate.format(player.strikeoutRate)),
    statMarkup("볼넷률 · 상대 타자 대비", METRICS.walkRate.format(player.walkRate)),
    statMarkup("WHIP", METRICS.whip.format(player.whip)),
    statMarkup("이닝", player.inningsRaw),
    statMarkup("상대한 타자", Number(player.battersFaced).toLocaleString("ko-KR")),
  );
  el.outcomePick.textContent = `${player.pick}번`;
  el.outcomeTeam.textContent = player.team;
}

function averageRanks(values) {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = Array(values.length);
  let start = 0;
  while (start < sorted.length) {
    let end = start + 1;
    while (end < sorted.length && sorted[end].value === sorted[start].value) end += 1;
    const average = ((start + 1) + end) / 2;
    for (let i = start; i < end; i += 1) ranks[sorted[i].index] = average;
    start = end;
  }
  return ranks;
}

function pearsonCorrelation(a, b) {
  const meanA = a.reduce((sum, value) => sum + value, 0) / a.length;
  const meanB = b.reduce((sum, value) => sum + value, 0) / b.length;
  let numerator = 0;
  let sumSqA = 0;
  let sumSqB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    numerator += da * db;
    sumSqA += da * da;
    sumSqB += db * db;
  }
  const denominator = Math.sqrt(sumSqA * sumSqB);
  return denominator === 0 ? null : numerator / denominator;
}

function spearmanCorrelation(xValues, yValues) {
  if (xValues.length < 3) return null;
  return pearsonCorrelation(averageRanks(xValues), averageRanks(yValues));
}

function svgElement(name, attributes = {}, text = "") {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  if (text) element.textContent = text;
  return element;
}

function niceTicks(minValue, maxValue, desiredCount = 5) {
  if (minValue === maxValue) {
    const padding = Math.abs(minValue) > 0 ? Math.abs(minValue) * 0.1 : 1;
    minValue -= padding;
    maxValue += padding;
  }
  const rawStep = (maxValue - minValue) / desiredCount;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = factor * magnitude;
  const first = Math.ceil(minValue / step) * step;
  const ticks = [];
  for (let value = first; value <= maxValue + step * 0.001; value += step) {
    ticks.push(Number(value.toPrecision(12)));
  }
  return ticks;
}

function drawScatter(players, metric) {
  const width = Math.max(320, Math.round(el.chart.clientWidth || 820));
  const height = width < 520 ? 330 : 370;
  const margin = { top: 16, right: 18, bottom: 62, left: width < 520 ? 58 : 68 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const xValues = players.map((player) => Number(player.pick));
  const yValues = players.map((player) => Number(player[metric.key]));
  const xMin = Math.max(0, Math.min(...xValues) - 2);
  const xMax = Math.max(...xValues) + 2;
  let yMin = Math.min(...yValues);
  let yMax = Math.max(...yValues);
  if (yMin === yMax) {
    const padding = Math.abs(yMin) > 0 ? Math.abs(yMin) * 0.1 : 1;
    yMin -= padding;
    yMax += padding;
  } else {
    const padding = (yMax - yMin) * 0.08;
    yMin -= padding;
    yMax += padding;
  }
  const xScale = (value) => margin.left + ((value - xMin) / (xMax - xMin)) * plotWidth;
  const yScale = (value) => margin.top + plotHeight - ((value - yMin) / (yMax - yMin)) * plotHeight;
  const svg = svgElement("svg", {
    class: "scatter-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `${state.year}년 전체 선수 ${players.length}명의 ${metric.title} 산점도. 점에는 이름, 학교, 지명 순번이 표시됩니다.`,
    preserveAspectRatio: "xMidYMid meet",
  });

  for (const tick of niceTicks(yMin, yMax, 5)) {
    const y = yScale(tick);
    svg.append(
      svgElement("line", { x1: margin.left, y1: y, x2: width - margin.right, y2: y, class: "scatter-grid" }),
      svgElement("text", { x: margin.left - 10, y: y + 3, "text-anchor": "end", class: "scatter-tick" }, metric.format(tick)),
    );
  }
  for (const tick of niceTicks(xMin, xMax, width < 520 ? 4 : 6)) {
    const x = xScale(tick);
    svg.append(
      svgElement("line", { x1: x, y1: margin.top, x2: x, y2: margin.top + plotHeight, class: "scatter-grid" }),
      svgElement("text", { x, y: margin.top + plotHeight + 20, "text-anchor": "middle", class: "scatter-tick" }, String(tick)),
    );
  }
  svg.append(
    svgElement("line", { x1: margin.left, y1: margin.top + plotHeight, x2: width - margin.right, y2: margin.top + plotHeight, class: "scatter-axis" }),
    svgElement("line", { x1: margin.left, y1: margin.top, x2: margin.left, y2: margin.top + plotHeight, class: "scatter-axis" }),
    svgElement("text", { x: margin.left + plotWidth / 2, y: height - 12, "text-anchor": "middle", class: "scatter-axis-label" }, "지명 순번 (숫자가 작을수록 빠름)"),
    svgElement("text", { x: 15, y: margin.top + plotHeight / 2, transform: `rotate(-90 15 ${margin.top + plotHeight / 2})`, "text-anchor": "middle", class: "scatter-axis-label" }, metric.axis),
  );

  const viewed = new Set(state.viewedByYear[state.year]);
  const currentId = state.currentByYear[state.year];
  for (const player of players) {
    const isCurrent = player.id === currentId;
    const isViewed = viewed.has(player.id);
    const circle = svgElement("circle", {
      cx: xScale(Number(player.pick)),
      cy: yScale(Number(player[metric.key])),
      r: isCurrent ? 6.5 : 5,
      class: `scatter-point ${isCurrent ? "is-current" : isViewed ? "is-viewed" : "is-unseen"}`,
      tabindex: 0,
      role: "button",
      "aria-label": `${player.name} · ${player.school} · 지명 순번 ${player.pick}번`,
    });
    circle.append(svgElement("title", {}, `${player.name}\n${player.school}\n지명 순번 ${player.pick}번`));
    circle.addEventListener("click", () => selectPlayer(player));
    circle.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectPlayer(player);
      }
    });
    svg.append(circle);
  }
  el.chart.replaceChildren(svg);
}

function renderChart() {
  const yearData = currentYearData();
  if (!yearData) return;
  const metric = METRICS[state.metric];
  const players = yearData.players.filter((player) => Number.isFinite(Number(player[metric.key])));
  const xValues = players.map((player) => Number(player.pick));
  const yValues = players.map((player) => Number(player[metric.key]));
  const correlation = spearmanCorrelation(xValues, yValues);
  const current = currentPlayer();

  el.chartPeriod.textContent = `${state.year}년 · 고교 기록 ${yearData.recordPeriod}`;
  el.chartTitle.textContent = metric.title;
  el.sampleCount.textContent = `확인 ${state.viewedByYear[state.year].length}명 · 전체 ${players.length}명`;
  el.metricExplanation.textContent = metric.explanation;
  el.correlationSummary.replaceChildren(document.createTextNode("관계 정도 "));
  const value = document.createElement("strong");
  value.textContent = correlation === null ? "계산 불가" : correlation.toFixed(2);
  el.correlationSummary.append(value);
  const direction = correlation === null
    ? "유효값이 부족합니다"
    : correlation > 0
      ? `지명 순번이 늦을수록 ${metric.label}도 높아지는 경향`
      : correlation < 0
        ? `지명 순번이 늦을수록 ${metric.label}는 낮아지는 경향`
        : `${metric.label}와 지명 순번에서 뚜렷한 경향이 보이지 않습니다`;
  el.correlationSummary.append(document.createTextNode(` · ${direction}`));

  el.relationshipSummary.textContent = correlation === null
    ? `${state.year}년 전체 선수의 ${metric.label}와 지명 순번 관계를 계산할 수 없습니다.`
    : Math.abs(correlation) < 0.1
      ? `${state.year}년 전체 선수에서는 ${metric.label}와 지명 순번의 뚜렷한 경향이 보이지 않습니다.`
      : `${state.year}년 전체 선수에서는 지명 순번이 늦어질수록 ${metric.label} 값이 ${correlation > 0 ? "높아지는" : "낮아지는"} 경향입니다.`;
  setHidden(el.relationSection, !current);
  setPressed(el.metricButtons, state.metric, "metric");
  drawScatter(players, metric);
}

function selectPlayer(player) {
  const viewed = state.viewedByYear[state.year];
  if (!viewed.includes(player.id)) viewed.push(player.id);
  state.currentByYear[state.year] = player.id;
  renderPlayerCard();
  renderChart();
  el.playerCard.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "center",
  });
  el.playerName.focus({ preventScroll: true });
}

function onYearChange(year) {
  if (year === state.year) return;
  state.year = year;
  renderYearControls();
  renderPlayerCard();
  renderChart();
}

function bindEvents() {
  for (const button of el.yearButtons) {
    button.addEventListener("click", () => onYearChange(Number(button.dataset.year)));
  }
  for (const button of el.metricButtons) {
    button.addEventListener("click", () => {
      state.metric = button.dataset.metric;
      renderChart();
    });
  }
  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    if (resizeFrame) return;
    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = 0;
      renderChart();
    });
  });
}

async function init() {
  bindEvents();
  try {
    const response = await fetch(DATA_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`데이터 파일 응답 ${response.status}`);
    state.data = await response.json();
    if (!Array.isArray(state.data.years) || !state.data.years.some((year) => year.year === state.year)) {
      throw new Error("생성된 데이터에서 기본 연도를 찾을 수 없습니다.");
    }
    renderYearControls();
    renderPlayerCard();
    renderChart();
  } catch (error) {
    el.chart.textContent = "";
    el.loadError.textContent = `데이터 파일을 읽을 수 없습니다. 제공된 Excel 파일에서 데이터를 다시 생성하세요. (${error.message})`;
    setHidden(el.loadError, false);
  }
}

init();
