// backend/server.js — 最终稳定版本（使用 undici ProxyAgent）
// 完全兼容 OpenAI SDK，不会 timeout

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import { ProxyAgent, fetch } from "undici";  // 👈 使用 undici 内置代理器

dotenv.config();

// Clash Verge 代理端口（按你的实际端口 7897）
const proxyAgent = new ProxyAgent("http://127.0.0.1:7897");

const app = express();
app.use(cors());
app.use(express.json());

// 用代理 fetch 初始化 OpenAI SDK
const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  fetch: (url, options = {}) =>
    fetch(url, {
      ...options,
      dispatcher: proxyAgent,   // 👈 强制走代理（undici 风格）
    }),
});

app.post("/api/next", async (req, res) => {
  try {
    console.log("收到前端请求:", req.body);

    const completion = await client.chat.completions.create({
      model: "gpt-4.1-mini",
      messages: [
        { role: "system", content: "你是一位霍格华兹风格叙述者。" },
        { role: "user", content: "写一段故事并给出两个选项。" },
      ],
      temperature: 0.8,
    });

    const text = completion.choices?.[0]?.message?.content ?? "AI 没有返回内容。";

    res.json({
      text,
      characterName: "叙述者",
      characterPortrait: "assets/characters/student_default.png",
      isEnding: false,
      choices: [
        { text: "继续走进礼堂。", tags: ["courage"] },
        { text: "观察四周的魔法细节。", tags: ["reason"] },
      ],
    });

  } catch (err) {
    console.error("AI 调用出错:", err);
    res.status(500).json({
      error: "AI 生成失败",
      message: err.message,
      detail: err.response?.data || null,
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Backend listening on port", PORT);
});
