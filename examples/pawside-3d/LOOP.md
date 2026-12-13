# 星落 · 本地迭代手册

从这里开始。工程目录为原仓库的 `examples/pawside-3d`。完整包解压后进入 `Pawside`。网页可直接打开 `web/star/index.html`，工作室入口为 `web/index.html`。建议先看 [本次结论](docs/loop-engineering/results.md)、[项目审查](docs/loop-engineering/project-audit.md)、[竞品与授权](docs/loop-engineering/product-research.md) 和 [评测规则](docs/loop-engineering/evaluation-rubric.md)。

## 复跑

控制器面向本地 Linux，依赖 Python 3.10+、Node 22.12+、npm、g++、Mesa 的 libEGL.so.1 与 libGLESv2.so.2，以及带 libx264 的 FFmpeg。合成中文版对比片另需 fonts-noto-cjk。离屏实验不安装桌面钩子。只在受信任的代码上运行，快照内的 npm test 与构建脚本能执行本地代码。以下安装步骤会访问软件源，正式实验保持离线。

```bash
python3 -m venv "$HOME/.venvs/pawside-lab"
source "$HOME/.venvs/pawside-lab/bin/activate"
python -m pip install -r loop/requirements.txt
npm install --prefix "$VIRTUAL_ENV/node" --no-audit --no-fund @napi-rs/canvas@0.1.100
export NODE_PATH="$VIRTUAL_ENV/node/node_modules"
python -m unittest discover -s tests
npm test
npm run reference:check
```

完整包里的原始快照与 GitHub 85de4d4 的 76 个文件逐一核对过。用以下命令重新做一次从观察、生成候选到评测的实验。书写补丁的工作在独立目录中进行，原始文件不会被替换。

```bash
BASE=artifacts/loop-runs/20261212T153836Z-052b58/baseline/source
python loop/control.py run --source "$BASE" --iterations 1
```

如果仅应用差异补丁，则把 BASE 指向单独检出的原始产品子目录。每次执行会打印新的运行目录。以下命令各自独立，按目的选择。没有 --source 时读取眼前的产品，已修复的问题不会重复修改。

```bash
python loop/control.py eval
python loop/control.py run --source "$BASE" --iterations 5 --objective improve_pet_vitality
python loop/control.py run --source "$BASE" --iterations 3 --objective staged
python loop/control.py history
JOB=artifacts/loop-runs/20261212T153836Z-052b58
python loop/control.py compare "$JOB/baseline/evidence" "$JOB/round-01/evidence"
python loop/control.py resume "$JOB"
```

用新输出的目录替换 JOB 来恢复中断中的任务。已结束任务只检查完整性并重报原状态。退出码 2 表示业务停止，查看 state.json 的 terminal、plan.json、report.md、request.json 或 next.json。评测模式退出 0 表示采集完成，具体门槛看 report.json。异常看 blocked.json 和对应日志。重新运行会创建新目录，改动工具后不能续跑旧实验。控制器不能替代人工决定产品方向。

- 默认最多 5 轮，任务失败最多额外重试 2 次，两轮无新收益停止。单次总时限 2,400 秒，文件预算 650 MiB，执行阶段边界复核。付费调用、模型调用预算均为 0，仅约束本地控制器。没有后台常驻进程。
- staged 依次处理追星、作息、邀请，前提是没有新回归且输入指纹匹配。性能告警或缺少必要平台时可提前停止。此路径用于分离诊断，不含第三轮网格优化。只选一项时可用 tracking、rest 或 story，后两者需对应的上一步快照。
- 只会自动应用已审配方。缺少匹配时保留待办。开发者或本地 Codex 在另一工作树改草稿，用 `python loop/prepare.py BASE DRAFT OUTPUT` 生成 proposed.json 与 changes.patch。审查后再在下次实验前登记到 loop/recipes 和 backlog.json。禁止执行未知命令或在当前实验改判据。新问题需要新配方，无通用自编程服务。
- 运行现场包含独立 source、evidence、日志和报告。仅 hard_gates_passed 为真才能更新 best_verified。退回时使用原快照重新建候选，不覆盖用户工作区。报告中的 candidate_commit 为空表示没有创建提交，candidate_snapshot 可核对源码。R1 手动编排，R2、R3 各自启动全新控制器，故内部编号均从 1 开始。补充复验见 reassessment，以 [汇总](docs/loop-engineering/results.md) 为准。

## 调试动作与画面对照

```bash
node tests/scene.cjs . tests/example-scene.json /tmp/paw-scene
node --expose-gc loop/soak.cjs . /tmp/paw-cpu.json 90
python tests/compare.py "$JOB/baseline/evidence" "$JOB/round-01/evidence" /tmp/paw-comparison.mp4
python tests/compact.py artifacts/loop-runs/20261212T152627Z-e12fce/round-01 "$JOB/round-01"
```

回放脚本用 synthetic 输入，配置支持角色、性格、种子、机位、空闲秒数、道具、隐私与事件时间线。强制 orbit 等动作需 testOnly 为真，不能用于自然行为结论。soak 只测提交到图形驱动以前的 CPU 路径。compact 对比 R2、R3 的同姿态输出，含大小切换与影片校验。

## 浏览器与实机复评

1. 在独立测试机准备好 Chromium 和录像支持，可用 `python -m playwright install chromium`。执行 `python loop/control.py run --source "$BASE" --browser`。默认每次浏览器停留 60 秒。半小时单测可把构建好的 star.html、studio.html 复制到一个新目录，再运行 `PAWSIDE_SOAK_SECONDS=1800 python loop/browser.py 该目录`。单独运行不能改写先前封存结果。
2. 使用相同候选构建桌面端。运行方式见 README。Windows 与 macOS 分别至少 8 小时。记录设备、系统、CPU、GPU、内存、句柄、输入至显示、屏幕比例、权限、置顶和穿透、隐私、拖拽、恢复、切换、崩溃和泄漏趋势。不能收集真实输入内容。由实际验收者在目录 PACK 创建 device.json，字段为 source（报告的 candidate_snapshot）、reviewer、signed_off，另有 windows 和 macos 两个对象，各含 hours、ok、refs。引用脱敏文件须以 windows- 或 macos- 开头，支持 csv/json/png/mp4/txt，每件小于 40 MiB，合计小于 80 MiB。
3. 指向新运行的试验目录，执行 `python loop/device.py "$JOB/round-01/evidence" PACK "$JOB/round-01/attested"`。这会建立加签材料副本。个人签认属于可信评审流程，无密码学身份认证。
4. 按评分规则在 attested/review.json 记录 manifest（上步输出的 SHA-256）、reviewer、kind、human_approval、critical 和 ratings。键名 visual、animation、autonomy、interaction、performance、product，分别含 score、reason、refs。视觉引用 PNG，动画同时引用 film.mp4 和 film.json，性能引用 perf.json。缺观察的项直接省略。模型意见填写 kind 为 model，不得替人签名。人工核对后才可填写 human 和授权通过。执行 `python loop/control.py review "$JOB/round-01"`。设备包无法弥补缺失的浏览器证据。审核完成仍不会推送、合并、部署或发布。

## 首键唤醒与验收边界

运行 `node --test tools/star-studio.test.cjs` 或 `npm test`。用合成事件检查工作室待机、主动打盹、安静睡眠后的首键：检查动作让位、一次落爪对应同一键帽、长按不重复、松键复位。另测沉浸页两帧间的短按，以及小窗的匿名节奏和隐私保护。测试复用产品事件处理器与三维姿态，浏览器、时钟、图形驱动和 IPC 为替身；不能据此推断系统监听或实际显示延迟。

新一轮 `report.json` 的 `desktop_evidence` 分列 Windows 与 macOS，只有两边绑定本次源码、签认、引用各自封存材料且各满 8 小时才同时为 `attested`。缺记录、未封存、证据不符、时长不足、实测失败分别显示 `missing`、`unsealed`、`unverified`、`incomplete`、`failed`。单边签认或浏览器通过都不能代替另一边。新测试只影响新运行，不改写历史结论。
