const assert = require("node:assert/strict");
const test = require("node:test");

const { buildFeedbackPrompt, validateItem } = require("../skills/teach/assets/lesson-feedback.js");

const options = [
  { key: "a", text: "缓存命中" },
  { key: "b", text: "缓存穿透" },
  { key: "c", text: "缓存雪崩" },
];

function snapshot(items, extra = {}) {
  return {
    lesson: { path: "lessons/0001-cache.html", title: "缓存三问题" },
    generatedAt: "2026-12-01 21:40",
    session: 1,
    items,
    moods: [],
    overall: "",
    asks: [],
    notes: [],
    ...extra,
  };
}

test("先错后对的题按首次作答记为答错，错题写出我的选择和正确选项全文", () => {
  const prompt = buildFeedbackPrompt(snapshot([
    { id: "q1", prompt: "大量 key 同时过期叫什么？", options, answer: "c", picks: ["b", "c"] },
  ]));
  assert.match(prompt, /^\/teach /);
  assert.match(prompt, /\| q1 \| 大量 key 同时过期叫什么？ \| B\. 缓存穿透 \| 答错 \| 2 \|/);
  assert.match(prompt, /- 我的首次选择：B\. 缓存穿透\n- 正确选项：C\. 缓存雪崩/);
  assert.match(prompt, /首次答对 0 \/ 已作答 1 \/ 共 1 题/);
});

test("没作答的题列为未作答，不计入已作答；空的小节写（无）", () => {
  const prompt = buildFeedbackPrompt(snapshot([
    { id: "q1", prompt: "p1", options, answer: "a", picks: ["a"] },
    { id: "q2", prompt: "p2", options, answer: "b", picks: [] },
  ]));
  assert.match(prompt, /\| q2 \| p2 \| — \| 未作答 \| 0 \|/);
  assert.match(prompt, /首次答对 1 \/ 已作答 1 \/ 共 2 题/);
  assert.match(prompt, /## 错题\n\n（无）/);
  assert.match(prompt, /- 标签：（未选）\n- 意见：（无）/);
  assert.match(prompt, /## 回答 Agent 的问题\n\n（无）/);
  assert.match(prompt, /## 分节批注\n\n（无）\n$/);
});

test("整体感受、问题回答、分节批注原样进入；重开页面的会话写明可能看过答案", () => {
  const prompt = buildFeedbackPrompt(snapshot([], {
    session: 3,
    moods: ["太难", "例子不够"],
    overall: "想看真实事故",
    asks: [
      { prompt: "下一课先讲穿透还是击穿？", options: [{ key: "a", text: "穿透" }, { key: "b", text: "击穿" }], pick: "b", text: "击穿更常见" },
      { prompt: "要不要加练习？", options: [{ key: "y", text: "要" }], pick: null, text: "" },
    ],
    notes: [{ section: "雪崩", kind: "没看懂", text: "过期时间加随机值为什么有效？" }],
  }));
  assert.match(prompt, /- 标签：太难、例子不够\n- 意见：想看真实事故/);
  assert.match(prompt, /1\. \*\*下一课先讲穿透还是击穿？\*\* B\. 击穿；补充：击穿更常见/);
  assert.match(prompt, /2\. \*\*要不要加练习？\*\* 未选/);
  assert.match(prompt, /1\. \[没看懂\] 小节「雪崩」：过期时间加随机值为什么有效？\n$/);
  assert.match(prompt, /第 3 次（之前的会话可能已看过答案）/);
});

test("不判分的题记为未判分，不进错题", () => {
  const prompt = buildFeedbackPrompt(snapshot([
    { id: "self", prompt: "能独立画出流程吗？", options: [{ key: "y", text: "能" }], answer: null, picks: ["y"] },
  ]));
  assert.match(prompt, /\| self \| .* \| Y\. 能 \| 未判分 \| 1 \|/);
  assert.match(prompt, /## 错题\n\n（无）/);
});

test("题干里的竖线和换行不破坏表格", () => {
  const prompt = buildFeedbackPrompt(snapshot([
    { id: "q1", prompt: "a | b\nc", options, answer: "a", picks: ["a"] },
  ]));
  assert.match(prompt, /\| q1 \| a \\\| b c \| A\. 缓存命中 \| 答对 \| 1 \|/);
});

test("课件写错时拒绝：缺题号、题号重复、正确选项不在选项里", () => {
  const seen = new Map([["q1", {}]]);
  assert.match(validateItem({ id: "", prompt: "p", options, answer: "a" }, new Map()), /缺少题号/);
  assert.match(validateItem({ id: "q1", prompt: "p", options, answer: "a" }, seen), /q1 重复/);
  assert.match(validateItem({ id: "q2", prompt: "p", options, answer: "d" }, seen), /q2 的正确选项 d 不在选项里/);
  assert.equal(validateItem({ id: "q2", prompt: "p", options, answer: "a" }, seen), null);
  assert.equal(validateItem({ id: "q3", prompt: "p", options, answer: null }, seen), null);
});
