---
name: pawside-evaluate
description: Independently inspect Pawside renders and event trajectories before reading implementation claims.
---

先读取 evaluation-rubric.md。评测时隐藏开发者总结，优先观察两份 film.mp4、原始 PNG 和 film.json。按相同帧号检查角色姿势、视线与星星、手与键盘、睡醒和接管。对照 320×240、390×844 和 960×720 画面。明确是离屏还是系统窗口。

先写可见事实与帧号，然后核实 trace.json、vitality.json、rest.json、story.json、perf.json 和测试日志。检查脚本哈希、种子、采样、单位、浏览器状态和错误。行为分数要说明八个种子的结果。CPU 场景准备与 GPU 读回分开。不要把帧数或录制速率当作客户端 FPS。

提交独立意见。引用与 manifest 一致的文件和具体片段。检查到实际退化时写 critical 和原因，缺证据的维度留空。不得给自己签人工审核或伪造设备记录。禁止修改产品与规则。
