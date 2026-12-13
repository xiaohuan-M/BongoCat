---
name: pawside-develop
description: Fix one measured Pawside Starfall motion, gaze or autonomy defect in an isolated local snapshot.
---

先读项目 AGENTS.md、LOOP.md 和上次的 plan.json、report.json。找最短的复现片段，将失败原因和预期变化写在计划中。一次只处理与该目标有关的代码。不要看评测者的期望分数。

1. 复制被测 source 到独立草稿目录。禁止改 loop、tools、门槛和基线。输入仅允许使用 tests/example-scene.json 等合成事件。
2. 星星先定位、猫再追视。区分眼、头、耳、身体的时序。睡眠保持生命感。当前可见道具退场前不得重置坐标。保留三个游戏的去重记忆。
3. 用 node tests/scene.cjs 和相应的 loop/*.cjs 比较基线与草稿。记录数值和反例，确认用户操作优先。运行原有 55 项测试。
4. 用 python loop/prepare.py BASE DRAFT OUTPUT 生成待审补丁。不要把补丁直接安装进当轮控制器。交接来源、修改清单、指标预期、限制和失败证据给独立评测者。未得到新的授权不推送、发布或启动模型执行器。
