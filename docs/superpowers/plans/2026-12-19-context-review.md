# CodeShift 上下文校对实施计划

> 使用开发工作流的执行计划模块按任务实施，每一项先复现，再编写修复并验证。

**目标** 让校对结果解释原文依据，在数据和作者立场存在歧义时保留原话。没有常驻模型，不让报告离开浏览器。

**架构** 原始改动列表保留连续 ID 和文档顺序，证据核对独立于原稿改写。前端从原稿重新生成选中项，后端只对源代码使用现有语法树。

**技术** React、TypeScript、Vitest、Python、tree-sitter、pytest。

## 约束

本地开发分支。保留格式、引用、保护词、手改和原件下载。不安装推理服务，不将内容送到第三方，不部署。

## 一、代码

- [x] 在 backend/tests/test_rewrite.py 和 test_structure.py 对照单位名、命名碰撞、稳定性和简单遍历，执行 `python -m pytest tests/test_rewrite.py tests/test_structure.py -q` 确认旧行为。
- [x] 在 backend/app/services/naming.py 调整 _shorten，refactor.py 的 _collect 只扩展可证明来自形参的简单循环。验证保持 `elapsed_time_ms` 且 `custom_score_value` 精简为 `custom_score`，二次处理稳定。

## 二、实验报告

- [x] 在 frontend/src/lab/style.test.ts 和 tex.test.ts 添加对照组、词界、否定和单位换算样例，执行 `pnpm test src/lab`。
- [x] 在 style.ts、tex.ts、pdf.ts 以只读上下文保护比较关系，核对有明确单位的变化方向。LabOutcome.tsx 保留待处理选择并通过 workspace.test.tsx 验证。

## 三、课程报告

- [x] 在 frontend/src/humanities/context.test.ts 及 workspace.test.tsx 覆盖不同样本、证据范围、引文、修改后复核与下载，执行 `pnpm test src/humanities`。
- [x] 使用 prose.ts 和 context.ts 关联近邻证据。对同一结论，9 人支持 3 人反对时显示冲突，12 人全支持时避免误报，无数据时请作者核实。修改后的建议与导出选择一致。
- [x] Humanities.tsx、Proof.tsx、humanities.css 让用户能按依据复核、采纳和撤销。SiteChrome.tsx 区分工作区的能力和隐私边界。

## 四、交付

- [x] 更新 README，执行前端 `pnpm test`、`pnpm lint`、`pnpm build`，后端 `python -m pytest -q`、`ruff check .`、`mypy app`。复核变更，验证桌面与手机视口的实际交互、下载和未上传报告。

## 验证记录

- 前端共 203 项通过。ESLint、TypeScript 与 Vite 生产构建成功。
- 后端共 244 项通过。Ruff 格式检查、lint 和 mypy 通过。
- 实测两份工科原稿和五份文科原稿。全部撤销后七份文件逐字节与原稿相同。核对了可提取的数值和引号内容，PDF 抽查首页。处理样稿时未观察到 POST 请求。
- 核对页检查 320、360、390、768、1280、1440 像素六种宽度。浏览器实测前文票数反转后撤回过时建议，可重新采纳新概括并下载。跨段引文与作者手写内容另有回归测试。
- 适用范围限于可识别的句型、单位和近邻证据。不能由未提及的数字推断立场，也不能用样稿的结果推算所有文件的效果。