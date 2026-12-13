---
name: pawside-direct
description: Run a bounded Pawside experiment, adjudicate regressions and prepare a reproducible handoff.
---

工作目录为 Pawside。读取 loop/config.json、backlog.json 和上轮 state.json，核对时间、调用、费用、空间与最多五轮限制。运行 python loop/control.py history。若已有未终止试验，核对版本后 resume 同一目录。没有明确授权不可修改远端。

观察、诊断和计划交给产品角色。设计与动画角色各提供一项可验证的体验标准。开发者只改白名单范围。评测者独立看图和影片。使用 run 或 eval，具体见 LOOP.md。查看进程结束状态、完整日志、manifest 和版本指纹。对性能超限执行 ABBAAB 复验，保留初测。

未知错误没有已审变更时，输出一个最小修复任务，保留现场。不要重放未经审核的生成代码、修改评测器、递归启动 Codex 或自行增加预算。按硬门决定继续、隔离、回退或未验证。报告写入本轮目录，经验写入 lessons-learned.md。
