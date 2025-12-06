// 轻量版前端模拟（与后端 Streamlit 逻辑一致但纯浏览器）
// 说明：这里不调用 FRED，直接使用确定性合成数据，便于 GitHub 直接打开查看。

function buildBaseData() {
  const years = Array.from({ length: 29 }, (_, i) => 2000 + i); // 2000-2028

  const industrial = linspace(50, 250, years.length);
  const gdp = linspace(10000, 27000, years.length);
  const oil = linspace(35, 80, years.length).map((v, i) => v + 10 * Math.sin((i / years.length) * 3));

  const lcoe = years.map((y) => {
    if (y <= 2010) return -200;
    if (y <= 2015) return lerp(y, 2010, 2015, -200, -50);
    if (y <= 2019) return lerp(y, 2015, 2019, -50, 0);
    if (y <= 2024) return lerp(y, 2019, 2024, 0, 60);
    // 外推
    const slope = (60 - 0) / (2024 - 2019);
    return 60 + slope * (y - 2024);
  });

  const frack = years.map((y) => {
    const growth = Math.log1p(Math.max(y - 2010, 0));
    const maxGrowth = Math.log1p(2024 - 2010);
    return 1 + (growth / maxGrowth) * (3.5 - 1);
  });

  const policy = {
    subsidy: years.map((y) => {
      if (y <= 2008) return 2;
      if (y <= 2016) return 5;
      if (y <= 2020) return 2;
      if (y <= 2024) return 9;
      return 4; // 默认未来可被场景改写
    }),
    permit: years.map((y) => {
      if (y <= 2008) return 5;
      if (y <= 2016) return 5;
      if (y <= 2020) return 8;
      if (y <= 2024) return 3;
      return 9;
    }),
    tariff: years.map((y) => {
      if (y <= 2017) return 1;
      if (y <= 2020) return 7;
      if (y <= 2024) return 8;
      return 9;
    }),
  };

  return { years, industrial, gdp, oil, lcoe, frack, policy };
}

function linspace(start, end, n) {
  const step = (end - start) / (n - 1);
  return Array.from({ length: n }, (_, i) => start + step * i);
}

function lerp(x, x0, x1, y0, y1) {
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

function zscore(arr) {
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const std = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
  return arr.map((v) => (v - mean) / std);
}

function simulateTargets(data) {
  // 不加噪声，保证可重复
  const zInd = zscore(data.industrial);
  const zGdp = zscore(data.gdp);
  const zOil = zscore(data.oil);
  const zFrack = zscore(data.frack);
  const zLcoe = zscore(data.lcoe);

  const fossil = data.years.map((_, i) =>
    100 +
    8 * zInd[i] +
    6 * zGdp[i] -
    4 * zOil[i] +
    3 * zFrack[i] +
    2 * (data.policy.permit[i] / 10)
  );

  const renewable = data.years.map((_, i) =>
    50 +
    10 * zLcoe[i] +
    8 * (data.policy.subsidy[i] / 10) -
    4 * (data.policy.tariff[i] / 10) +
    3 * zGdp[i]
  );

  return { fossil, renewable };
}

function applyScenario(data, params) {
  // 2025-2028 区间
  const futureIdx = data.years.map((y, i) => (y >= 2025 ? i : -1)).filter((v) => v >= 0);
  const startInd = data.industrial[futureIdx[0] - 1];
  const startGdp = data.gdp[futureIdx[0] - 1];
  const indRate = params.industrialGrowth / 100;
  const gdpRate = params.gdpGrowth / 100;

  futureIdx.forEach((pos, k) => {
    data.industrial[pos] = startInd * (1 + indRate) ** (k + 1);
    data.gdp[pos] = startGdp * (1 + gdpRate) ** (k + 1);
    data.oil[pos] = params.oilPrice;
    data.policy.subsidy[pos] = params.subsidy;
    data.policy.permit[pos] = params.permit;
    data.policy.tariff[pos] = params.tariff;
  });
}

function makeTable(years, fossil, renewable) {
  const rows = years
    .map((y, i) => {
      if (y < 2025) return "";
      return `<tr>
        <td>${y}</td>
        <td>${fossil[i].toFixed(2)}</td>
        <td>${renewable[i].toFixed(2)}</td>
      </tr>`;
    })
    .filter(Boolean)
    .join("");
  return `<table>
    <thead><tr><th>年份</th><th>Fossil Usage</th><th>Renewable Usage</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function plotChart(years, fossil, renewable) {
  const split = years.findIndex((y) => y > 2024);
  const histYears = years.slice(0, split);
  const futYears = years.slice(split);
  const fossilHist = fossil.slice(0, split);
  const fossilFut = fossil.slice(split);
  const renHist = renewable.slice(0, split);
  const renFut = renewable.slice(split);

  const trace1 = {
    x: histYears, y: fossilHist, type: "scatter", mode: "lines",
    name: "化石 - 历史", line: { color: "#d62728", dash: "solid" }
  };
  const trace2 = {
    x: futYears, y: fossilFut, type: "scatter", mode: "lines",
    name: "化石 - 场景预测", line: { color: "#d62728", dash: "dash" }
  };
  const trace3 = {
    x: histYears, y: renHist, type: "scatter", mode: "lines",
    name: "可再生 - 历史", line: { color: "#2ca02c", dash: "solid" }
  };
  const trace4 = {
    x: futYears, y: renFut, type: "scatter", mode: "lines",
    name: "可再生 - 场景预测", line: { color: "#2ca02c", dash: "dash" }
  };

  Plotly.newPlot("chart", [trace1, trace2, trace3, trace4], {
    margin: { t: 30, r: 10, l: 50, b: 50 },
    xaxis: { title: "年份" },
    yaxis: { title: "相对使用量（模拟）" },
    legend: { orientation: "h", x: 0, y: 1.1 }
  }, { displayModeBar: false });
}

function run() {
  const params = {
    industrialGrowth: parseFloat(document.getElementById("industrialGrowth").value) || 8,
    gdpGrowth: parseFloat(document.getElementById("gdpGrowth").value) || 3,
    oilPrice: parseFloat(document.getElementById("oilPrice").value) || 60,
    subsidy: parseFloat(document.getElementById("subsidy").value) || 4,
    permit: parseFloat(document.getElementById("permit").value) || 9,
    tariff: parseFloat(document.getElementById("tariff").value) || 9,
  };

  const base = buildBaseData();
  applyScenario(base, params);
  const targets = simulateTargets(base);

  plotChart(base.years, targets.fossil, targets.renewable);
  document.getElementById("tableContainer").innerHTML = makeTable(base.years, targets.fossil, targets.renewable);
}

document.getElementById("runBtn").addEventListener("click", run);
// 初始运行
run();

