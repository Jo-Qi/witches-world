// ---------- DOM 获取 ----------
const storyTextEl = document.getElementById("story-text");
const choicesEl = document.getElementById("choices");
const portraitEl = document.getElementById("character-portrait");
const nameEl = document.getElementById("character-name");
const bgmEl = document.getElementById("bgm");

const statEls = {
  courage: document.getElementById("stat-courage"),
  caution: document.getElementById("stat-caution"),
  coop: document.getElementById("stat-coop"),
  solo: document.getElementById("stat-solo"),
  emotion: document.getElementById("stat-emotion"),
  reason: document.getElementById("stat-reason"),
};

const btnSave = document.getElementById("btn-save");
const btnLoad = document.getElementById("btn-load");
const btnToggleBgm = document.getElementById("btn-toggle-bgm");

// ---------- 游戏状态 ----------
let gameState = {
  history: [],
  stats: {
    courage: 0,
    caution: 0,
    coop: 0,
    solo: 0,
    emotion: 0,
    reason: 0,
  },
  currentCharacter: {
    name: "你",
    portrait: "assets/characters/student_default.png",
  },
  phase: "intro",
};

// ---------- UI 更新 ----------
function renderStats() {
  Object.keys(gameState.stats).forEach((key) => {
    statEls[key].textContent = gameState.stats[key];
  });
}

function setCharacter(name, portraitPath) {
  gameState.currentCharacter.name = name;
  gameState.currentCharacter.portrait = portraitPath;
  nameEl.textContent = name;
  portraitEl.src = portraitPath;
}

function setStoryText(text) {
  storyTextEl.textContent = text;
}

function setChoices(choices) {
  choicesEl.innerHTML = "";
  choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.textContent = choice.text;
    btn.addEventListener("click", () => {
      handleChoice(choice);
    });
    choicesEl.appendChild(btn);
  });
}

// ---------- 存档 / 读档 ----------
const SAVE_KEY = "hogwarts_vn_save";

function saveGame() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(gameState));
  alert("存档成功！");
}

function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) {
    alert("还没有存档。");
    return;
  }
  gameState = JSON.parse(raw);
  // 恢复 UI
  setCharacter(
    gameState.currentCharacter.name,
    gameState.currentCharacter.portrait
  );
  renderStats();
  // 读档后我们可以简单地让 AI 重新生成下一步
  requestNextStep("你从记忆中回到了故事的这一刻。", []);
}

btnSave.addEventListener("click", saveGame);
btnLoad.addEventListener("click", loadGame);

// ---------- BGM ----------
let bgmPlaying = false;

btnToggleBgm.addEventListener("click", () => {
  if (bgmPlaying) {
    bgmEl.pause();
  } else {
    bgmEl.play().catch(() => {
      // 有的浏览器会阻止自动播放
    });
  }
  bgmPlaying = !bgmPlaying;
});

// ---------- 学院倾向更新 ----------
function applyTendencyChange(tags) {
  // tags: ["courage", "coop"] 之类
  tags.forEach((tag) => {
    if (gameState.stats[tag] !== undefined) {
      gameState.stats[tag] += 1;
    }
  });
  renderStats();
}

// ---------- 选择处理 ----------
function handleChoice(choice) {
  // 记录历史
  gameState.history.push({
    type: "choice",
    text: choice.text,
    tags: choice.tags || [],
  });

  applyTendencyChange(choice.tags || []);

  // 根据选择推进阶段（很简单的示意）
  if (gameState.history.length > 10 && gameState.phase === "intro") {
    gameState.phase = "mid";
  }
  if (gameState.history.length > 20 && gameState.phase === "mid") {
    gameState.phase = "finale";
  }

  // 请求 AI 生成下一段剧情
  requestNextStep(choice.text, choice.tags || []);
}

// ---------- 向后端要 AI 剧情 ----------
async function requestNextStep(lastChoiceText, tags) {
  console.log("requestNextStep 开始", { lastChoiceText, tags });

  setStoryText("魔力正在流动，正在生成你的故事……");
  setChoices([]);

  try {
    console.log("准备发送 fetch 请求");

    const res = await fetch("http://localhost:3000/api/next", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        history: gameState.history,
        stats: gameState.stats,
        phase: gameState.phase,
        lastChoiceText,
        lastChoiceTags: tags,
      }),
    });

    console.log("收到了响应，状态码:", res.status);

    if (!res.ok) {
      throw new Error("后端返回错误状态：" + res.status);
    }

    const data = await res.json();
    console.log("解析 JSON 成功:", data);

    setStoryText(data.text);
    setCharacter(
      data.characterName || gameState.currentCharacter.name,
      data.characterPortrait || gameState.currentCharacter.portrait
    );

    if (data.isEnding) {
      setChoices([
        {
          text: "再来一局，开启新的学期命运",
          tags: [],
        },
      ]);
    } else {
      setChoices(
        data.choices.map((c) => ({
          text: c.text,
          tags: c.tags,
        }))
      );
    }
  } catch (err) {
    console.error("requestNextStep 出错：", err);
    setStoryText("魔法通讯出了点问题，请稍后再试。");
  }
}


// 初始化：播放 BGM，并向后端请求开场剧情
window.addEventListener("load", () => {
  renderStats();
  setCharacter("新生", "assets/characters/student_default.png");
  requestNextStep("游戏开始", []);
});
