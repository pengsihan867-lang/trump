// 全局阈值与基准（集中管理，避免硬编码）
const MIN_INDEX = 0;
const MAX_INDEX = 100;
const BASELINE = 50;

// 模式划分配置
const MODE_RULES = [
  { name: "美国人模式", key: "american", min: 70, description: "高动能与外向节奏，偏冲劲和快速试错。" },
  { name: "过渡模式", key: "transition", min: 40, description: "状态可上可下，习惯微调就能看到明显变化。" },
  { name: "日本人模式", key: "japanese", min: 0, description: "稳重、克制但可能压抑，需要温和地唤起动力。" }
];

// 核心问卷配置（权重、选项与负向建议）
const FACTORS = {
  sleep: {
    label: "睡眠情况",
    weight: 12,
    options: [
      { label: "每天 7–9 小时，作息稳定", score: 1, advice: "继续保持固定睡眠窗口，晚间避免长时间补光。" },
      { label: "5–6.5 小时或作息混乱", score: 0 },
      { label: "经常熬夜 <5 小时，昼夜颠倒", score: -1, advice: "先锁定统一起床时间，两周内逐步提前入睡，减少晚间屏幕刺激。" }
    ]
  },
  exercise: {
    label: "运动频率",
    weight: 12,
    options: [
      { label: "每周 ≥4 次，每次 ≥30 分钟出汗", score: 1, advice: "循序渐进增加力量与有氧搭配，避免一次性过量。" },
      { label: "每周 1–3 次", score: 0.3, advice: "增加一次短时快走或拉伸，维持每周 4 次节奏。" },
      { label: "几乎不运动", score: -1, advice: "从每周 2 次 20 分钟快走或自重训练开始，记录体感变化。" }
    ]
  },
  intimacy: {
    label: "性 / 亲密关系",
    weight: 8,
    options: [
      { label: "不想回答 / 跳过", score: 0 },
      { label: "稳定且满意", score: 1, advice: "保持沟通与边界感，留出彼此的恢复时间。" },
      { label: "偶尔 / 感觉一般", score: 0 },
      { label: "长期没有且主观压抑", score: -0.8, advice: "尝试建立安全的情感交流渠道，先关注情绪调节与身体舒适度。" }
    ]
  },
  stimuli: {
    label: "短视频 / 色情 / 游戏刺激",
    weight: -8,
    options: [
      { label: "≤30 分钟/天，可随时停下", score: 0.3, advice: "保持自控边界，必要时设置番茄钟，避免滑入长时段。" },
      { label: "30–120 分钟/天", score: 0 },
      { label: ">2 小时/天，难以控制", score: -1, advice: "设定应用限额或物理闹钟，睡前一小时转为读纸质书或拉伸。" }
    ]
  },
  social: {
    label: "社交联系",
    weight: 10,
    options: [
      { label: "有高质量线下社交", score: 1, advice: "维持每周至少一次线下面对面交流，避免只线上漂浮。" },
      { label: "以线上为主", score: 0 },
      { label: "几乎无社交 / 回避", score: -1, advice: "先从短时低压力的线下会面开始，例如散步或喝咖啡，逐步增加时长。" }
    ]
  },
  goal: {
    label: "长期目标感",
    weight: 12,
    options: [
      { label: "有清晰 1–3 年目标，且每周推进", score: 1, advice: "将长期目标拆成周度可执行清单，定期复盘节奏。" },
      { label: "只有模糊想法", score: 0 },
      { label: "完全没方向", score: -1, advice: "写下三件想尝试的小目标，选一件在七天内做一次，降低启动成本。" }
    ]
  },
  focus: {
    label: "深度专注 / 工作学习",
    weight: 10,
    options: [
      { label: "每天 ≥2 小时深度专注", score: 1, advice: "继续固定专注时段，保持单任务，避免多窗口打断。" },
      { label: "0.5–2 小时", score: 0 },
      { label: "几乎没有", score: -1, advice: "从每天 25 分钟单任务开始，逐步叠加到 2 组番茄。" }
    ]
  },
  hobby: {
    label: "兴趣爱好 / 沉浸体验",
    weight: 8,
    options: [
      { label: "有持续投入的爱好", score: 1, advice: "保持每周固定时段练习，并偶尔输出作品或记录。" },
      { label: "爱好闲置", score: 0 },
      { label: "完全没有", score: -1, advice: "尝试 30 分钟低门槛体验（素描、口语练习、短篇写作），记录愉悦感。" }
    ]
  },
  substance: {
    label: "烟酒 / 物质使用",
    weight: -10,
    options: [
      { label: "不吸烟，少量饮酒", score: 0.3, advice: "保持节制，饮酒前后补水，确保睡眠质量不受干扰。" },
      { label: "偶尔失控", score: -0.3, advice: "限定饮用频次与量，提前安排替代活动，如无糖饮料或短暂散步。" },
      { label: "频繁酗酒 / 重度依赖", score: -1, advice: "寻求专业帮助，设置零酒精日，并告知可信赖朋友协助监督。" }
    ]
  }
};

const POSITIVE_MAINTAIN = [
  "继续记录情绪与体感，避免短视频等即时刺激挤占深度专注时间。",
  "保持固定的作息与运动节奏，必要时每季度做一次小复盘。",
  "尝试把高能量时段用于最重要的任务，把低能量安排在社交或恢复上。"
];

const SMALL_TWEAKS = [
  "为吴泽凯设定一条“最小可行改动”，例如每天多 10 分钟步行。",
  "用计时器限制碎片刺激时长，空出的时间用于微型目标推进。",
  "周末做一次 30 分钟复盘，找出最影响情绪的 1 个生活细节并微调。"
];

const elements = {
  factorsContainer: document.getElementById("factorsContainer"),
  scoreDisplay: document.getElementById("scoreDisplay"),
  modeBadge: document.getElementById("modeBadge"),
  scoreLabel: document.getElementById("scoreLabel"),
  explanation: document.getElementById("explanation"),
  suggestionList: document.getElementById("suggestionList"),
  baselineNote: document.querySelector(".baseline")
};

function clamp(min, max, value) {
  return Math.min(max, Math.max(min, value));
}

function buildFactors() {
  Object.entries(FACTORS).forEach(([key, factor]) => {
    const card = document.createElement("div");
    card.className = "factor-card";

    const top = document.createElement("div");
    top.className = "factor-top";

    const title = document.createElement("h3");
    title.textContent = factor.label;
    top.appendChild(title);

    const weightTag = document.createElement("div");
    weightTag.className = "weight";
    weightTag.textContent = `权重 ${factor.weight}`;
    top.appendChild(weightTag);

    const select = document.createElement("select");
    select.dataset.factorKey = key;

    factor.options.forEach((opt) => {
      const optionEl = document.createElement("option");
      optionEl.value = opt.score;
      optionEl.textContent = opt.label;
      select.appendChild(optionEl);
    });

    const defaultOption = factor.options.find((opt) => opt.score === 0) || factor.options[0];
    select.value = defaultOption.score;

    select.addEventListener("change", handleChange);

    card.appendChild(top);
    card.appendChild(select);
    elements.factorsContainer.appendChild(card);
  });
}

function readSelections() {
  const selects = elements.factorsContainer.querySelectorAll("select");
  return Array.from(selects).reduce((acc, selectEl) => {
    const key = selectEl.dataset.factorKey;
    acc[key] = Number(selectEl.value);
    return acc;
  }, {});
}

function calculateIndex(selections) {
  let total = BASELINE;
  Object.entries(selections).forEach(([key, score]) => {
    const weight = FACTORS[key].weight;
    total += weight * score;
  });
  return clamp(MIN_INDEX, MAX_INDEX, total);
}

function findMode(index) {
  return MODE_RULES.find((rule) => index >= rule.min) || MODE_RULES[MODE_RULES.length - 1];
}

function renderModeBadge(mode) {
  elements.modeBadge.textContent = mode.name;
  elements.modeBadge.classList.remove("mode-american", "mode-transition", "mode-japanese");
  if (mode.key === "american") elements.modeBadge.classList.add("mode-american");
  if (mode.key === "transition") elements.modeBadge.classList.add("mode-transition");
  if (mode.key === "japanese") elements.modeBadge.classList.add("mode-japanese");
}

function buildExplanation(mode, index) {
  const rounded = index.toFixed(1);
  if (mode.key === "american") {
    return `吴泽凯的多巴胺指数为 ${rounded}，处于“${mode.name}”，表现为高动能、外向与尝试速度快。保持边界感与节奏感即可稳住状态。`;
  }
  if (mode.key === "transition") {
    return `吴泽凯的多巴胺指数为 ${rounded}，属于“${mode.name}”，既能快速拉升，也可能下滑。通过微调睡眠、运动或减少碎片刺激就能明显上扬。`;
  }
  return `吴泽凯的多巴胺指数为 ${rounded}，目前是“${mode.name}”，代表稳重但动力偏低。建议用温和的日常习惯把节奏重新点燃。`;
}

function findOptionByScore(factorKey, score) {
  return FACTORS[factorKey].options.find((opt) => Number(opt.score) === Number(score));
}

function buildSuggestions(selections, mode) {
  const list = [];
  Object.entries(selections).forEach(([key, score]) => {
    if (score < 0) {
      const option = findOptionByScore(key, score);
      const advice = option?.advice || `在 ${FACTORS[key].label} 上尝试小幅改善即可。`;
      list.push(`${FACTORS[key].label}：${advice}`);
    }
  });

  if (list.length === 0) {
    const source = mode.key === "american" ? POSITIVE_MAINTAIN : SMALL_TWEAKS;
    source.forEach((tip) => list.push(tip));
  }

  return list;
}

function renderSuggestions(items) {
  elements.suggestionList.innerHTML = "";
  items.forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    elements.suggestionList.appendChild(li);
  });
}

function handleChange() {
  const selections = readSelections();
  const score = calculateIndex(selections);
  const mode = findMode(score);

  elements.scoreDisplay.textContent = score.toFixed(1);
  renderModeBadge(mode);
  elements.explanation.textContent = buildExplanation(mode, score);

  const suggestions = buildSuggestions(selections, mode);
  renderSuggestions(suggestions);
}

function init() {
  if (elements.scoreLabel) {
    elements.scoreLabel.textContent = `多巴胺指数（${MIN_INDEX}-${MAX_INDEX}）`;
  }
  if (elements.baselineNote) {
    elements.baselineNote.textContent = `基准值 BASELINE = ${BASELINE}；当前选择与各项权重乘积之和实时叠加并限定在 ${MIN_INDEX}–${MAX_INDEX}。`;
  }
  buildFactors();
  handleChange();
}

document.addEventListener("DOMContentLoaded", init);

