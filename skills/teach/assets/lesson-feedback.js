// ==========================================================================
// L3
//   COORD: skills/teach/assets/lesson-feedback.js
//   INPUT: 课件里的 .quiz 块（data-q、data-answer、button[data-option]、.quiz-prompt）；
//          .ask 块（data-ask、button[data-option]、.ask-prompt），Agent 想让学习者回答的问题；
//          main 下的 h2 小节标题；其他组件经 LessonFeedback.record({id, prompt, options, answer, pick}) 报告的作答
//   OUTPUT: 每个 h2 后的「批注」入口、右上角「反馈」入口、页面末尾的反馈面板；
//          「复制反馈」写入剪贴板的课程反馈提示词，「下载 .md」保存同一文本
//   POS: teach 工作区 assets/ 的起步组件；每节课引用它，工作区副本以本文件为准
//   TEST: node --test test/teach-lesson-feedback.test.js
// L5
//   PARAM: 作答按题号聚合；首次作答定结果，后续作答只累加尝试次数
//   PARAM: answer 为 null 的题不判分（自评、开放练习）
//   FAIL: 题号缺失或重复、正确选项不在选项里 → 面板显示错误并禁用复制与下载
// L6
//   CHAIN: 反馈的处理步骤归 skills/teach/SKILL.md「处理课程反馈」；本文件只写记录
//   CHAIN: 面板分区借鉴 nishuzumi/show-me-you-want-skill 的反馈页（MIT）
// ==========================================================================
(function (root) {
  "use strict";

  const RESULT = { right: "答对", wrong: "答错", ungraded: "未判分", skipped: "未作答" };
  const MOODS = ["太简单", "刚好", "太难", "节奏太快", "例子不够", "练习太少", "和学习目标脱节", "想要更多图示"];
  const NOTE_KINDS = ["没看懂", "有错误", "想深入", "建议"];

  const HEADER = [
    "/teach 处理下面的课程反馈。",
    "",
    "这份反馈由课件页面按我的实际操作生成。「作答记录」和「错题」是页面记录，不是我的转述；其余各节是我手写或点选的意见。",
  ];

  // --------------------------------------------------------------------------
  // 纯函数：判分与提示词
  // --------------------------------------------------------------------------
  function resultOf(item) {
    if (item.picks.length === 0) return "skipped";
    if (item.answer == null) return "ungraded";
    return item.picks[0] === item.answer ? "right" : "wrong";
  }

  function optionText(item, key) {
    const option = item.options.find((o) => o.key === key);
    return option ? `${key.toUpperCase()}. ${option.text}` : key;
  }

  function cell(text) {
    return String(text).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
  }

  function orNone(lines) {
    return lines.length ? lines : ["", "（无）"];
  }

  function row(item) {
    const first = item.picks.length ? optionText(item, item.picks[0]) : "—";
    return `| ${cell(item.id)} | ${cell(item.prompt)} | ${cell(first)} | ${RESULT[item.result]} | ${item.picks.length} |`;
  }

  function wrongBlock(item) {
    return [
      "",
      `### ${item.id}：${item.prompt}`,
      `- 选项：${item.options.map((o) => optionText(item, o.key)).join(" / ")}`,
      `- 我的首次选择：${optionText(item, item.picks[0])}`,
      `- 正确选项：${optionText(item, item.answer)}`,
    ];
  }

  function askLine(ask, i) {
    const pick = ask.pick ? optionText(ask, ask.pick) : "未选";
    const text = ask.text.trim() ? `；补充：${ask.text.trim()}` : "";
    return `${i + 1}. **${ask.prompt}** ${pick}${text}`;
  }

  function noteLine(note, i) {
    return `${i + 1}. [${note.kind}] 小节「${note.section}」：${note.text.trim()}`;
  }

  function sessionLine(session) {
    const note = session > 1 ? "（之前的会话可能已看过答案）" : "";
    return `- 本页作答会话：第 ${session} 次${note}`;
  }

  function quizSection(items) {
    const count = (r) => items.filter((item) => item.result === r).length;
    return [
      `## 作答记录（首次答对 ${count("right")} / 已作答 ${items.length - count("skipped")} / 共 ${items.length} 题）`,
      "",
      "| 题号 | 题目 | 我的首次选择 | 结果 | 尝试次数 |",
      "| --- | --- | --- | --- | --- |",
      ...items.map(row),
      "",
      "## 错题",
      ...orNone(items.filter((item) => item.result === "wrong").flatMap(wrongBlock)),
    ];
  }

  function opinionSection(s) {
    const mood = s.moods.length ? s.moods.join("、") : "（未选）";
    return [
      "## 整体感受",
      "",
      `- 标签：${mood}`,
      `- 意见：${s.overall.trim() || "（无）"}`,
      "",
      "## 回答 Agent 的问题",
      ...orNone(s.asks.length ? ["", ...s.asks.map(askLine)] : []),
      "",
      "## 分节批注",
      ...orNone(s.notes.length ? ["", ...s.notes.map(noteLine)] : []),
    ];
  }

  function buildFeedbackPrompt(s) {
    const items = s.items.map((item) => ({ ...item, result: resultOf(item) }));
    return [
      ...HEADER,
      "",
      "## 课件",
      `- 文件：${s.lesson.path}`,
      `- 标题：${s.lesson.title}`,
      `- 生成时间：${s.generatedAt}`,
      sessionLine(s.session),
      "",
      ...quizSection(items),
      "",
      ...opinionSection(s),
      "",
    ].join("\n");
  }

  // 课件作者（agent）写错题目时直接暴露，不生成会误导课程 Agent 的反馈
  function validateItem(item, seen) {
    if (!item.id) return `有一道题缺少题号（data-q）：${item.prompt || "无题干"}`;
    if (seen.has(item.id)) return `题号 ${item.id} 重复`;
    if (item.answer == null) return null;
    if (item.options.some((o) => o.key === item.answer)) return null;
    return `题 ${item.id} 的正确选项 ${item.answer} 不在选项里`;
  }

  const api = { buildFeedbackPrompt, validateItem };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  // --------------------------------------------------------------------------
  // 浏览器状态：题目、问题、批注
  // --------------------------------------------------------------------------
  const doc = root.document;
  const items = new Map();
  const asks = [];
  const notes = [];
  const moods = new Set();
  const errors = [];
  let panel = null;

  function register(def) {
    const item = { id: def.id, prompt: def.prompt || "", options: def.options || [], answer: def.answer ?? null, picks: [] };
    const error = validateItem(item, items);
    if (error) errors.push(error);
    else items.set(item.id, item);
    return item;
  }

  function record(def) {
    const item = items.get(def.id) || register(def);
    item.picks.push(def.pick);
    refresh();
  }

  function text(node) {
    return node ? node.textContent.trim() : "";
  }

  function el(tag, attrs = {}, ...children) {
    const node = doc.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => (k.startsWith("on") ? node.addEventListener(k.slice(2), v) : node.setAttribute(k, v)));
    node.append(...children);
    return node;
  }

  function options(block) {
    return [...block.querySelectorAll("button[data-option]")].map((b) => ({ key: b.dataset.option, text: text(b), button: b }));
  }

  // --------------------------------------------------------------------------
  // 测验：首次作答后揭晓并锁定
  // --------------------------------------------------------------------------
  function reveal(quiz, answer, pick) {
    quiz.querySelectorAll("button[data-option]").forEach((button) => {
      button.disabled = true;
      if (button.dataset.option === answer) button.classList.add("is-answer");
    });
    quiz.querySelector(`button[data-option="${pick}"]`).classList.add(pick === answer ? "is-right" : "is-wrong");
    const explain = quiz.querySelector(".quiz-explain");
    if (explain) explain.hidden = false;
  }

  function bindQuiz(quiz) {
    const opts = options(quiz);
    const item = register({
      id: quiz.dataset.q,
      prompt: text(quiz.querySelector(".quiz-prompt")),
      answer: quiz.dataset.answer,
      options: opts.map(({ key, text }) => ({ key, text })),
    });
    const onPick = (event) => {
      if (item.picks.length) return;
      const pick = event.currentTarget.dataset.option;
      record({ id: item.id, pick });
      reveal(quiz, item.answer, pick);
    };
    opts.forEach(({ button }) => button.addEventListener("click", onPick));
  }

  // --------------------------------------------------------------------------
  // Agent 的问题：移进面板，单选可改，附可选补充
  // --------------------------------------------------------------------------
  function bindAsk(block) {
    const opts = options(block);
    const ask = { id: block.dataset.ask, prompt: text(block.querySelector(".ask-prompt")), options: opts, pick: null, text: "" };
    const select = (key) => {
      ask.pick = key;
      opts.forEach(({ key: k, button }) => button.classList.toggle("is-picked", k === key));
    };
    opts.forEach(({ key, button }) => button.addEventListener("click", () => select(key)));
    block.append(el("textarea", { rows: 2, placeholder: "补充（可选）", oninput: (e) => (ask.text = e.target.value) }));
    asks.push(ask);
    return block;
  }

  // --------------------------------------------------------------------------
  // 分节批注：每个 h2 旁一个低调入口，展开后选类别写一句
  // --------------------------------------------------------------------------
  function chips(labels, onPick) {
    return labels.map((label) => el("button", { type: "button", class: "lf-chip", onclick: (e) => onPick(label, e.currentTarget) }, label));
  }

  function pickOne(group, button) {
    group.querySelectorAll(".lf-chip").forEach((b) => b.classList.toggle("is-picked", b === button));
  }

  function noteForm(section) {
    let kind = NOTE_KINDS[0];
    const kinds = el("div", { class: "lf-chips" }, ...chips(NOTE_KINDS, (k, b) => ((kind = k), pickOne(kinds, b))));
    kinds.firstChild.classList.add("is-picked");
    const body = el("textarea", { rows: 2, placeholder: "这一节哪里卡住了？" });
    const form = el("div", { class: "lf-note-form", hidden: "" }, kinds, body);
    const add = () => {
      if (!body.value.trim()) return;
      notes.push({ section, kind, text: body.value });
      body.value = "";
      form.hidden = true;
      refresh();
    };
    form.append(el("div", { class: "lf-actions" }, el("button", { type: "button", class: "lf-primary", onclick: add }, "添加批注")));
    return form;
  }

  function bindSection(heading) {
    const form = noteForm(text(heading));
    const toggle = el("button", { type: "button", class: "lf-note-toggle", title: "给这一节写批注", onclick: () => (form.hidden = !form.hidden) }, "＋ 批注");
    heading.append(toggle);
    heading.after(form);
  }

  // --------------------------------------------------------------------------
  // 样式：继承课程共享样式表的字体与配色，只用细线和留白；
  //       课程样式表可覆盖 --lf-ink、--lf-paper、--lf-right、--lf-wrong
  // --------------------------------------------------------------------------
  const STYLE = `
:where(:root){--lf-ink:#111;--lf-paper:#fffff8;--lf-right:#2f6f3e;--lf-wrong:#a33a2a}
.quiz,.ask,#lesson-feedback,.lf-note-form{--lf-rule:color-mix(in srgb,currentColor 18%,transparent);--lf-muted:color-mix(in srgb,currentColor 55%,transparent)}
.quiz{margin:1.5rem 0}
.quiz button[data-option],.ask button[data-option]{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-left:2px solid var(--lf-rule);padding:.35rem .75rem;margin:.15rem 0;cursor:pointer}
.quiz button[data-option]::before,.ask button[data-option]::before{content:attr(data-option) ".";text-transform:uppercase;color:var(--lf-muted);margin-right:.6rem;font-variant-numeric:tabular-nums}
.quiz button[data-option]:hover:not(:disabled),.ask button[data-option]:hover{border-left-color:currentColor}
.quiz button:disabled{cursor:default;opacity:.55}
.quiz button.is-answer{opacity:1;border-left-color:var(--lf-right);color:var(--lf-right)}
.quiz button.is-answer::after{content:" ✓"}
.quiz button.is-wrong{opacity:1;border-left-color:var(--lf-wrong);color:var(--lf-wrong)}
.quiz button.is-wrong::after{content:" ✗ 你的首次选择"}
.quiz-explain{margin:.75rem 0 0;padding-left:.75rem;border-left:2px solid var(--lf-rule);color:var(--lf-muted)}
.ask button.is-picked{border-left-color:currentColor;font-weight:600}
.ask textarea{margin-top:.4rem}
.lf-note-toggle{margin-left:.75rem;font:inherit;font-size:.6em;font-weight:normal;color:inherit;background:none;border:0;padding:0;cursor:pointer;opacity:.3;vertical-align:middle;transition:opacity .15s}
:hover>.lf-note-toggle,.lf-note-toggle:focus-visible{opacity:.75}
.lf-note-form{margin:.5rem 0 1.25rem;padding:.25rem 0 .25rem 1rem;border-left:2px solid var(--lf-rule)}
#lesson-feedback{margin:4rem 0 3rem;padding-top:1.5rem;border-top:1px solid var(--lf-rule)}
#lesson-feedback>h2{margin:0;font-weight:normal;font-variant:small-caps;letter-spacing:.06em}
.lf-summary{margin:.25rem 0 0;color:var(--lf-muted);font-size:.9em}
.lf-summary.is-error{color:var(--lf-wrong)}
.lf-group{margin-top:2rem}
.lf-label{margin:0 0 .6rem;font-size:.8em;letter-spacing:.08em;color:var(--lf-muted)}
.lf-chips{display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0}
.lf-chip{font:inherit;font-size:.85em;color:inherit;background:none;border:1px solid var(--lf-rule);border-radius:999px;padding:.15rem .75rem;cursor:pointer}
.lf-chip:hover{border-color:currentColor}
.lf-chip.is-picked{background:var(--lf-ink);color:var(--lf-paper);border-color:var(--lf-ink)}
#lesson-feedback textarea,.lf-note-form textarea,.ask textarea{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:.95em;color:inherit;background:transparent;border:0;border-bottom:1px solid var(--lf-rule);padding:.4rem 0;resize:vertical}
#lesson-feedback textarea:focus,.lf-note-form textarea:focus,.ask textarea:focus{outline:none;border-bottom-color:currentColor}
.lf-notes{margin:0;padding-left:1.25rem}
.lf-notes li{margin:.3rem 0}
.lf-notes .lf-kind{color:var(--lf-muted);margin-right:.4rem}
.lf-link{font:inherit;font-size:.85em;color:var(--lf-muted);background:none;border:0;padding:0 0 0 .5rem;cursor:pointer;text-decoration:underline}
.lf-empty{margin:0;color:var(--lf-muted);font-style:italic}
.lf-actions{display:flex;align-items:center;gap:1rem;margin-top:.75rem}
.lf-primary{font:inherit;color:var(--lf-paper);background:var(--lf-ink);border:0;border-radius:4px;padding:.45rem 1.1rem;cursor:pointer}
.lf-primary:disabled{opacity:.35;cursor:not-allowed}
.lf-status{color:var(--lf-muted);font-size:.85em}
#lesson-feedback details{margin-top:1rem}
#lesson-feedback summary{cursor:pointer;color:var(--lf-muted);font-size:.85em}
#lesson-feedback .lf-output{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.8em;line-height:1.5;border:1px solid var(--lf-rule);padding:.75rem;margin-top:.5rem}
#lf-entry{position:fixed;right:1.25rem;bottom:1.25rem;font:inherit;font-size:.85em;color:var(--lf-ink);background:var(--lf-paper);border:1px solid color-mix(in srgb,var(--lf-ink) 25%,transparent);border-radius:999px;padding:.35rem .9rem;cursor:pointer;box-shadow:0 1px 6px rgba(0,0,0,.08)}
#lf-entry:hover{border-color:var(--lf-ink)}`;

  function moodTags() {
    return chips(MOODS, (mood, tag) => {
      if (moods.has(mood)) moods.delete(mood);
      else moods.add(mood);
      tag.classList.toggle("is-picked", moods.has(mood));
    });
  }

  function noteItem(note, i) {
    const remove = el("button", { type: "button", class: "lf-link", onclick: () => notes.splice(i, 1) && refresh() }, "删除");
    return el("li", {}, el("span", { class: "lf-kind" }, `${note.section} · ${note.kind}`), note.text.trim(), remove);
  }

  function refresh() {
    if (!panel) return;
    const all = [...items.values()];
    const answered = all.filter((item) => item.picks.length).length;
    const summary = panel.querySelector(".lf-summary");
    summary.classList.toggle("is-error", errors.length > 0);
    summary.textContent = errors.length
      ? `课件配置错误，不能生成反馈：${errors.join("；")}`
      : `已作答 ${answered} / ${all.length} 题 · 批注 ${notes.length} 条`;
    const list = notes.length ? notes.map(noteItem) : [el("p", { class: "lf-empty" }, "点小节标题旁的「＋ 批注」添加。")];
    panel.querySelector(".lf-notes").replaceChildren(...list);
    doc.getElementById("lf-entry").textContent = notes.length ? `反馈 · ${notes.length}` : "反馈";
  }

  function group(label, ...children) {
    return el("div", { class: "lf-group" }, el("p", { class: "lf-label" }, label), ...children);
  }

  function buildPanel(session, askBlocks) {
    const output = el("textarea", { class: "lf-output", rows: 14, readonly: "" });
    const preview = el("details", {}, el("summary", {}, "预览提示词"), output);
    const status = el("span", { class: "lf-status", role: "status" });
    const overall = el("textarea", { class: "lf-overall", rows: 2, placeholder: "这节课整体怎么样？想调整什么？" });
    const prompt = () => snapshotPrompt(session, overall.value);
    const copy = el("button", { type: "button", class: "lf-primary lf-copy", onclick: () => copyOut(preview, output, status, prompt()) }, "复制反馈");
    const save = el("button", { type: "button", class: "lf-link lf-download", onclick: () => download(output, prompt()) }, "下载 .md");
    [copy, save].forEach((b) => (b.disabled = errors.length > 0));
    return el("section", { id: "lesson-feedback" },
      el("h2", {}, "课后反馈"),
      el("p", { class: "lf-summary" }),
      group("整体感受", el("div", { class: "lf-chips" }, ...moodTags()), overall),
      ...(askBlocks.length ? [group("Agent 想请你确认", ...askBlocks)] : []),
      group("分节批注", el("ol", { class: "lf-notes" })),
      group("交给 Agent", el("div", { class: "lf-actions" }, copy, save, status), preview));
  }

  function snapshotPrompt(session, overall) {
    return buildFeedbackPrompt({
      lesson: { path: lessonPath(), title: doc.title },
      generatedAt: stamp(new Date()),
      session,
      items: [...items.values()],
      moods: MOODS.filter((m) => moods.has(m)),
      overall,
      asks,
      notes,
    });
  }

  async function copyOut(preview, output, status, value) {
    output.value = value;
    try {
      await root.navigator.clipboard.writeText(value);
      status.textContent = "已复制，粘贴给课程 Agent。";
    } catch {
      preview.open = true;
      output.focus();
      output.select();
      status.textContent = "自动复制被拒绝，文本已全选，按 ⌘C / Ctrl+C。";
    }
  }

  function download(output, value) {
    output.value = value;
    const name = lessonPath().split("/").pop().replace(/\.html?$/, "") + "-feedback.md";
    const a = el("a", { href: URL.createObjectURL(new Blob([value], { type: "text/markdown;charset=utf-8" })), download: name });
    doc.body.append(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
  }

  function lessonPath() {
    const parts = decodeURIComponent(root.location.pathname).split("/").filter(Boolean);
    return parts.slice(-2).join("/");
  }

  // 每次打开页面记一次会话；重开页面重答时，反馈会写明之前可能看过答案
  function nextSession(path) {
    const key = `teach-feedback-sessions:${path}`;
    try {
      const n = Number(root.localStorage.getItem(key) || 0) + 1;
      root.localStorage.setItem(key, String(n));
      return n;
    } catch {
      return 1;
    }
  }

  function stamp(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function init() {
    const host = doc.querySelector("main") || doc.body;
    host.querySelectorAll("h2").forEach(bindSection);
    doc.querySelectorAll(".quiz").forEach(bindQuiz);
    const askBlocks = [...doc.querySelectorAll(".ask")].map(bindAsk);
    doc.head.append(el("style", {}, STYLE));
    panel = buildPanel(nextSession(lessonPath()), askBlocks);
    host.append(panel);
    doc.body.append(el("button", { id: "lf-entry", type: "button", onclick: () => panel.scrollIntoView({ behavior: "smooth" }) }));
    refresh();
  }

  root.LessonFeedback = { ...api, record };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window === "undefined" ? globalThis : window);
