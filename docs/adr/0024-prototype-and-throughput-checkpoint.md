# 原型实证与吞吐检查点

Status: accepted

Related: 取代 repo://docs/adr/0010-dimon-mode-entry.md 与 repo://AGENTS.md 中“默认单线执行”一条；补充 repo://docs/adr/0014-subagents-take-bulk-reads.md 与 repo://docs/adr/0021-architect-statechart-design-chain.md；repo://skills/prototype/SKILL.md；repo://skills/dimon-mode/SKILL.md

## Context

pstack（commit `4d5593ed7f5d978ab643800443aad3d8c131d289`）在 feature 剧本里先追踪受影响的子系统，再用 `/architect` 画两种形状；能用代码判定的分歧用 prototype 跑出实证，不写长篇抽象计划，也不对抽象计划做对抗审查，因为它们制造进展幻觉。动工前在 todo 里写 4 项吞吐检查点。

本仓已有与 pstack 一致的 `architect`。缺口有三个：没有路由到原型，运行时的 `prototype` 指向 mattpocock 原版（原型写在正式代码旁边，依赖 throwaway branch 归档）；吞吐检查点曾在改写 investigate 与剧本时被删除；“默认单线执行”与 pstack 的“共享写入默认拆开”冲突。

## Decision

- 新增本仓自有 `skills/prototype`，合并 mattpocock `prototype` 与 pstack prototype playbook，新增 RUN 分支。原型一律写在仓库外的 scratch 目录，因为放在正式代码旁边容易忘记清理。裁决写进来源 Issue 或 Spec。
- `dimon-mode` 遇到能靠运行判定的分歧时走 `prototype`；`to-spec` 第 5 步先原型后写决定。
- `dimon-mode` 新增「吞吐检查点」节，`implement`、`playbooks/small-change.md` 和 `AGENTS.md` 指向它。共享写入默认拆开，只为真实不变量串行，取代“默认单线执行”。MMF 级拆分仍归 `to-tickets`。

## Consequences

- 派生项目模板 `template/AGENTS.md` 的同一条要同步。
- Magpie 库与 `~/.claude/skills/prototype` 改指本仓目录。
