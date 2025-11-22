import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const MODEL = process.env.MODEL_NAME || "gpt-4.1-mini";

// 把 stats 映射到“学院气质”文本描述
function describeHouseTendency(stats) {
  const pairs = [];

  if (stats.courage >= stats.caution + 2) {
    pairs.push("你偏向勇敢、冲动，类似格兰芬多的气质");
  } else if (stats.caution >= stats.courage + 2) {
    pairs.push("你偏向谨慎、计划周详，类似拉文克劳或赫奇帕奇的气质");
  }

  if (stats.coop >= stats.solo + 2) {
    pairs.push("你更重视合作与伙伴");
  } else if (stats.solo >= stats.coop + 2) {
    pairs.push("你更习惯独自行动，独立承担风险");
  }

  if (stats.emotion >= stats.reason + 2) {
    pairs.push("你更感性，容易被情绪与关系驱动");
  } else if (stats.reason >= stats.emotion + 2) {
    pairs.push("你更理性，习惯分析后再行动");
  }

  if (pairs.length === 0) {
    pairs.push("你的特质还比较均衡，暂时难以归类到某个学院气质");
  }

  return pairs.join("；");
}

// 生成系统提示词（Story rules）
function buildSystemPrompt(phase, stats) {
  const tendency = describeHouseTendency(stats);

  let phaseInstruction = "";
  if (phase === "intro") {
    phaseInstruction = "现在是新学期的开端，着重介绍主角、舍友、学院氛围以及一个即将出现的校园危机伏笔。";
  } else if (phase === "mid") {
    phaseInstruction = "现在是学期中段，校园危机逐渐升级，需要让玩家做出有意义的道德与策略选择。";
  } else if (phase === "finale") {
    phaseInstruction = `现在是结局阶段，请根据玩家的倾向生成一个与“学院荣誉”“魔法成长”“学校危机处理”有关的结局。玩家的学院气质为：${tendency}。`;
  }

  return `
你是一款霍格华兹风格互动视觉小说游戏的剧情生成引擎。

【世界观要求】
- 故事发生在霍格华兹魔法学校的新学期，可以是原作前后任意年代。
- 强调学院文化、友谊、校园危机与学院间的竞争。
- 不要照抄原作剧情，创作一个新的、但氛围相似的魔法校园故事。
- 可以出现“类似”的角色类型（严肃的魔法史老师、神秘的黑魔法防御老师等），但不要直接复制原著人物对白和长情节。

【交互与风格】
- 始终使用简体中文叙事，第二人称“你”。
- 每轮输出一小段剧情文本（3~8 句），然后给出 2~4 个可选择的行动。
- 文本风格接近魔法小说，带一点幽默感，但不要啰嗦。

【学院倾向与标签】
- 玩家行动会带有标签：勇气/谨慎、合作/独自、感性/理性（英文 tags: courage, caution, coop, solo, emotion, reason）。
- 你需要根据当前局面，合理给每个选项分配 1~2 个标签，供前端记录。

【多结局要求】
- 在最终阶段（phase = "finale"）时，你需要给出一个“结局文本”，并设置 isEnding = true。
- 结局类型可以是：
  1）你所在学院在此次事件中获得了极高荣誉；
  2）你作为巫师个人的魔法成长与成熟；
  3）你成功处理了整个学校的危机，避免灾难。
- 结局文本之后，不再提供普通剧情选项，只给出“再来一局”类的选项由前端处理。

${phaseInstruction}

玩家当前的学院气质描述为：${tendency}。

请严格按照我们约定的 JSON 格式输出。
`;
}

// 生成用户消息（包含 history）
function buildUserPrompt(body) {
  const { history, lastChoiceText } = body;

  const historyLines = history.map((item, idx) => {
    if (item.type === "choice") {
      return `选择${idx}: 玩家选择了「${item.text}」，标签：${(item.tags || []).join(", ")}`;
    } else if (item.type === "narration") {
      return `剧情${idx}: ${item.text}`;
    }
    return "";
  });

  return `
以下是到目前为止的剧情与玩家选择历史（按顺序）：
${historyLines.join("\n")}

玩家刚才的最新选择是：「${lastChoiceText}」。

请根据历史与最新选择，继续生成下一段剧情。
记住：只需要关注剧情本身和玩家的心理变化，不要输出任何 JSON 以外的文字说明。
`;
}

app.post("/api/next", async (req, res) => {
  try {
    const body = req.body;

    const systemPrompt = buildSystemPrompt(body.phase, body.stats);
    const userPrompt = buildUserPrompt(body);

    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `
请返回一个 JSON 对象，格式如下（不要多余文本）：

{
  "text": "剧情文本，3~8 句，适合视觉小说对话框展示。",
  "characterName": "当前说话或出现的主要角色名（例如：你、舍友、某教授）",
  "characterPortrait": "前端可用的立绘文件名（例如：student_default.png），如果不知道就填 'student_default.png'",
  "isEnding": true 或 false,
  "choices": [
    { "text": "选项 1 文本", "tags": ["courage", "coop"] },
    { "text": "选项 2 文本", "tags": ["caution", "solo"] }
  ]
}

注意：
- isEnding = true 时，choices 数组仍然可以提供 0~2 个象征性的“总结性”选择，但前端最终会自己提供“再来一局”按钮。
- 只输出 JSON，不要用 Markdown，不要附加解释文本。

现在根据历史生成下一段剧情：
${userPrompt}
        `,
        },
      ],
      temperature: 0.8,
    });

    const raw = completion.choices[0].message.content;

    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      // 如果模型没老实返回纯 JSON，可以做一点修正（简单版本：失败就给兜底剧情）
      console.error("JSON parse error:", e, raw);
      data = {
        text: "魔法意外地缠绕在一起，故事线暂时模糊了。稍作休息后，你决定重新整理思绪。",
        characterName: "叙述者",
        characterPortrait: "student_default.png",
        isEnding: false,
        choices: [
          { text: "深呼吸，重新审视局势。", tags: ["reason"] },
          { text: "不管了，继续往前闯。", tags: ["courage"] },
        ],
      };
    }

    res.json({
      text: data.text,
      characterName: data.characterName,
      characterPortrait:
        data.characterPortrait
          ? `assets/characters/${data.characterPortrait}`
          : "assets/characters/student_default.png",
      isEnding: !!data.isEnding,
      choices: data.choices || [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "AI 生成失败" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Hogwarts VN backend listening on port", PORT);
});
