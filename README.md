[![CodeShift · 代码整理与报告校对。9 人支持，3 人反对，应写成多数人支持。](.github/overview.svg)](https://submitready.onrender.com/humanities)

**CodeShift** 可以批量整理多语言项目的代码、注释和排版。校对报告时，逐项对照原文，核实结论是否符合实验读数或访谈记录。

| 在线试用 | 可以做什么 | 示例 |
| :--- | :--- | :--- |
| [代码改写](https://submitready.onrender.com/) | 上传文件或 ZIP，识别 200 种源码扩展名 | [代码差异](docs/images/codeshift-diff.png) |
| [工科报告](https://submitready.onrender.com/lab) | 精简 TeX 或文字版 PDF，核对读数变化方向 | [读数对照](docs/images/codeshift-lab-review.png) |
| [文科报告](https://submitready.onrender.com/humanities) | 核对访谈人数、观点与结论 | [访谈对照](docs/images/codeshift-context.png) |

**报告在浏览器内处理，代码会上传至服务端。** 改写使用预设规则，不调用第三方模型，不检测 AI 率，也不保证任何检测结果。切换工作区前请先下载结果。

[本地启动](#docker-compose-启动) · [开发环境](#本地开发) · [API 文档](docs/API.md) · [原版 SubmitReady 后端](#保留的-submitready-后端)

## 体验上下文校对

选择「文科报告」→「社会实践」→「试用示例」→「开始改写」。示例里有 9 人支持、3 人反对，结尾却说大家意见一致。校对页会显示对应的原始记录。可在「列出人数」和「概括观点」之间切换，点击「采用这条建议」和「应用选择」后下载。也可以保留原句或自己修改。

改变前文证据后，点击「应用选择」会再次校验原先采用的结论。依据不再支持的自动建议会撤回，手写内容仍保留。请查看[桌面版对照](docs/images/codeshift-context.png)和[手机深色模式](docs/images/codeshift-context-mobile.png)。

| 原文线索 | 校对方式 |
|---|---|
| 受访人数、态度与比例 | 针对相同议题核对人数合计、明确支持率与一致性。证据不足时保留原结论，提醒核实。 |
| 两段写法相近或心得过于笼统 | 指出可以对照的前文，检查下一段是否已有时间和行动。 |
| 实验读数从 900 mV 下降到 1.1 V | 换算单位后提示方向冲突，由作者核实原始记录。 |
| 对照组与本组分别读数 | 尽量保留主体与归属，区分「完全一致」和「并不完全一致」。 |

这些判断在浏览器中完成，无需模型下载或推理服务。往前查找调查证据最多看三个相邻正文片段，寻找相似表述最多比较十二个符合条件的片段。只识别部分明确的中文表述和常见单位。切换调查对象、近义改写、PDF 分栏或 TeX 命令拆分都可能影响判断，请对照原始材料确认。Word 和 TXT 使用手改后的选中文本重新核对，TeX 和 PDF 保留逐项取舍方式。

## 文科报告工作区

进入 `/humanities`，选择一种课程，点击「试用示例」即可体验。也可直接粘贴正文，或选择 Word、TXT、TeX、文字版 PDF。文稿只在当前浏览器处理。退出或刷新前请下载副本。

![文科报告工作区](docs/images/codeshift-humanities.png)

| 类型 | 校对重点 | 示例 |
|---|---|---|
| 悦读课 | 作品中的细节、原话与个人解读 | “在阅读《背影》的过程中” → “读《背影》时” |
| 党课心得 | 课堂讨论、个人体会、将来行动 | “通过本次党课的学习，我深刻认识到” → “这次党课让我认识到” |
| 社会实践 | 访谈、分工、样本范围与结论 | “我们对 12 位同学进行了访谈” → “我们访谈了 12 位同学” |
| 通用心得 | 反复出现的段首和缺少实例的感想 | “在与同学们进行讨论的过程中” → “和同学们讨论时” |

1. 可单独选择精简套话、调整句式、检查人称、写作建议。自动改写保留第一人称，标记同段“我”和“我们”的切换。引号、书名号、用户填写的保护词会尽量跳过。跨行、跨样式或排版复杂的引文请再次核对。
2. 开始改写后[逐段对照](docs/images/codeshift-humanities-review.png)。黄色标出原句中的改动范围，绿色标出改写部分。建议只用于核对，导出的正文不会包含批注、追问或自动补写的经历。
3. 可取消单项，或在 DOCX 与 TXT 中直接编辑建议段落、补入自己的细节。点击「应用选择」，按原文件重新生成后再下载。粘贴正文支持复制全文或导出 TXT。原文件名带有后缀 `-改写` 时表示实际发生了修改。

常规 DOCX 最大 20 MB，解压后最多 64 MB，单个 XML 最多 4 MB。只改正文，跳过标题样式、表格、脚注、链接和修订等。拒绝含宏、签名、加密或强制限制编辑的文档。新增文字会沿用相邻样式，长度变化可能影响换行与分页。TXT 使用 UTF-8，最大 2 MB。TeX 与 PDF 的限制见下表，支持逐项取舍。

设计参考了 [Humanizer-zh](https://github.com/syw2039/humanizer-zh/blob/main/SKILL.md) 对作者声音和引用的处理，以及 [zh-humanizer](https://github.com/yzongy/zh-humanizer/blob/main/README.md) 的规则检查思路。课程规则、跨段引文保护、文件回写和交互由本项目实现。参见 [文科规则](frontend/src/humanities/prose.ts)、[Word 处理](frontend/src/humanities/docx.ts) 和 [测试用例](frontend/src/humanities/prose.test.ts)。

## 工科实验报告工作区

启动 CodeShift 后，点击「工科报告」或直接访问站内 `/lab`。可用内置的 RC 电路示例试用。报告在浏览器的独立线程中处理，不上传，不执行 TeX 命令。

![实验报告工作区](docs/images/codeshift-lab.png)

1. 选择一份报告。第一人称可选自动改写、仅标记或保留。精简套话、简化实验措辞、标记待核实的结论可分别开关。
2. 点击「开始处理」，用「查看改动」按行号或页码核对。取消勾选可保留某一处原文，点「应用选择」将从原文件重新生成。对个人感想、结论依据不足等情况给出复核提示，不补写实验现象。
3. 下载与原文件扩展名相同的副本。改动过的文件名附加 `-改写`，未改动时提供原件。例句“综上所述，我们对输出电压进行了测量，读数为 4.98 V。”可改成“测量了输出电压，读数为 4.98 V。”

| 文件 | 支持范围 | 复核重点 |
|---|---|---|
| TeX | UTF-8 的 `.tex`、`.latex`、`.xelatex`，最多 2 MB | 处理正文，跳过常见数学环境、命令参数、注释、代码、图表和未知环境。保留换行与 BOM。自定义宏或跨行语句可能漏检，请在原工程中重新编译。 |
| PDF | 文字版，最多 20 MB、150 页 | 在原页面修改可识别的水平文字，保存后重新校验页数、修改页的文字及非文字对象类型。字体缺字或复杂排版可能跳过，无法安全回写时会报错。请检查间距、断行、公式、表格及图注。 |

扫描件需先做 OCR。加密或带数字签名的 PDF 请改用未加密、未签名的原稿。报告模式不处理 ZIP，代码工作区的 LaTeX 规则只处理源码注释。

[查看逐项改写对照截图](docs/images/codeshift-lab-review.png)

规则设计参考 [Humanizer](https://github.com/blader/humanizer/blob/main/SKILL.md) 的技术语体、[中文学术润色](https://github.com/Weijinchen/humanizer-zh/blob/main/SKILL.md) 的事实与限定语保护，以及 [de-AIGC-skill](https://github.com/zczjyq/de-AIGC-skill) 的 LaTeX 结构保护思路。实现见 [报告规则](frontend/src/lab/style.ts)、[TeX 扫描](frontend/src/lab/tex.ts) 和 [PDF 读写](frontend/src/lab/pdf.ts)。

## 代码改写工作区

上传单个文件或项目 ZIP，按语言选择结构改写、注释处理、排版整理和局部变量简写，保留原始文件名与目录。下载后请运行自己的编译、测试或仿真流程。

![CodeShift 工作台](docs/images/codeshift-preview.png)

## 试用流程

1. 点击「更多格式」，搜索语言、文件名或扩展名，选择「试用」。也可以拖入自己的源文件或 ZIP。
2. 选择强度，点击「优化代码结构」旁的规则数量，逐项选择。命名和排版可以独立开关。注释可以保留原文、精简或删除普通注释。程序会尝试保护许可证、编码声明及工具指令。
3. 点击「开始处理」。单文件按原始行号标注改动和命中的规则。ZIP 显示文件数量和每种结构改写的次数。点击「下载文件」保存，更换文件或修改选项会清除上一次的下载链接。

![单文件改动对比](docs/images/codeshift-diff.png)

## 支持的格式

「更多格式」列出 105 组语言与文件格式，每组有一份可直接试用的示例。单文件上传后，不适用的选项自动禁用。ZIP 中的源码按各自语言处理。

| 可用操作 | 组数 | 代表格式 |
|---|---:|---|
| 结构改写、注释、排版、局部变量简写 | 13 | C、C++、Python、Verilog / SystemVerilog、Java、JavaScript / JSX、TypeScript、TSX、Go、Rust、C#、Kotlin、Swift |
| 注释、排版 | 44 | VHDL、MATLAB、R、Julia、CUDA、Arduino、Dart、PHP、Ruby、Lua、Scala、SQL、CSS、SCSS 等 |
| 注释 | 48 | Bash、PowerShell、HTML、Vue、Svelte、XML、GraphQL、CMake、Make、Dockerfile 等 |

- 所有支持的后缀、示例及能力由[语言目录](backend/app/services/source_languages.py)提供，可通过 [API](docs/API.md) 查询。`.m` 按 MATLAB 解析，`.h` 按 C++ 解析，`.v` 按 Verilog 解析。汇编文件 `.asm` 和 `.s` 仅保留原件。
- 支持直接拖入 Makefile、GNUmakefile、Dockerfile、Containerfile、CMakeLists.txt、meson.build、Rakefile、Gemfile。这些文件放在 ZIP 的子目录中也能识别。
- 标记文件只处理可识别的注释。内嵌脚本和样式、JSX 标签及模板字符串按原样保留。排版只调整各语言可识别的间距。不同语言的解析器对方言和新语法支持程度不同。

## 改写规则

### 代码结构

网页默认使用标准强度并开启适用的结构规则。可在「优化代码结构」旁预览规则、单独勾选，也可以关闭整个开关。轻度只处理排版和注释。直接调用 API 时需显式传入 `refactors`，旧请求保持原有行为。

| 规则 | 示例或条件 | 最低强度 |
|---|---|---|
| 直接返回表达式 | 去掉只用于返回的简单局部变量，如把 `t = a + b` 和 `return t` 合并成 `return a + b` | 标准 |
| 简化布尔返回 | 两个分支分别返回真、假时，直接返回布尔结果。Python 会在需要时显式转换 | 标准 |
| 精简 range 参数 | Python 循环中的 `range(0, n, 1)` 变成 `range(n)` | 标准 |
| 简化循环更新 | 在声明了计数器的 `for` 循环中将 `i = i + 2` 改为 `i += 2` | 标准 |
| 合并连续位段 | Verilog 的 `{a[7:4], a[3:0]}` 变为 `a[7:0]`，要求同一降序输入总线且位段相邻 | 标准 |
| 压缩重复拼接 | Verilog 的 `{s, s, s, s}` 变为 `{4{s}}` | 标准 |
| 合并条件返回 | 把两条简单返回分支合成一条条件表达式，保留分支选择顺序 | 深度 |
| 合并嵌套判断 | 将只含直接返回的两层判断改为短路判断 | 深度 |
| 生成列表推导式 | 仅对创建空列表、遍历整数区间或普通函数形参、逐项追加并立即返回该列表的 Python 函数生效 | 深度 |

各语言适用的规则不同。可用「使用示例」切换到 Python，选深度后查看列表推导式等改动。每份源码最多执行 96 处结构改写，跳过依赖行号的文件和含注释的候选片段。结构改写会检查候选语法节点和改动范围以外的词法单元，然后再处理命名、排版和注释。服务不执行上传的代码，无法推断所有外部宏、运行时绑定和类型。使用前请复核差异并测试。

### 命名与排版

深度模式保留 `elapsed_time_ms` 等带单位或业务含义的长名称。对于 `custom_score_value` 等明确表示数值的局部变量，只在作用域和命名冲突检查通过时去掉冗余后缀。

| 强度 | 排版 | 命名 |
|---|---|---|
| 轻度 | 整理赋值和分隔符间距 | 保留原名 |
| 标准 | 额外整理运算符和代码块周围的空格 | 将常见的多词局部名简写，如 `final_result` 改为 `ans` |
| 深度 | 额外对齐可识别的 C、C++ 和 Verilog 代码块 | 仅对部分数值类局部名额外精简冗余后缀 |

- C 和 C++ 处理函数体内的简单声明与循环变量。宏、参数列表及可能涉及字符串化的调用参数会保守处理。
- Python 排版保留缩进层级，结构规则合并嵌套判断时会同步调整返回语句的缩进。保留文档字符串和函数接口。涉及反射、动态查找和闭包等高风险场景时会跳过改名。
- Verilog 和 SystemVerilog 只对可识别的过程块、函数或任务内部变量尝试改名，保留模块、端口及模块级信号。
- Java、JavaScript、TypeScript、TSX、Go、Rust、C#、Kotlin 和 Swift 只尝试简写声明后直接返回的简单局部变量。出现命名冲突、其他引用或复杂初始化时保留原名。
- 命名、注释和排版处理前后会检查语法树形状及非注释词法单元。Python 额外通过标准库 AST 校验。解析失败、编码不确定或验证未通过时返回原文。该检查无法证明行为等价。

### 精简注释

默认模式先去掉「步骤 1」等前缀，再结合相邻语句判断是否还有额外信息。比如 `return a + b` 上方的「计算两数之和」会整行删除，「先扩展到 9 位，保留进位」会保留。规则也覆盖简单的返回、结果输出、计数器初始化与自增、按位异或。

匹配依据是有限的中英文表达和语法结构。没有明确匹配时保留内容。遇到 `__LINE__` 等依赖源文件行号的写法，删除注释时会留下换行。单文件对比会显示删除前后的实际行号。

## 文件与隐私

默认上传上限 20 MiB。批量上传请使用未加密的标准 ZIP（存储或 Deflate），最多 2,000 个条目，展开后最多 100 MiB。每份源码改写上限 512 KiB，每包最多尝试改写 200 份、累计 4 MiB。超过处理预算的文件、其他语言和附件保留原文，内嵌压缩包不递归展开。无改动时直接返回原包。

尽量保留 UTF-8、带 BOM 的 UTF-16 和常见中文编码，以及原始换行。代码改写不会执行源码、调用第三方模型或写入检查历史。临时上传数据随请求结束清理。格式查询方式与响应字段见 [API 文档](docs/API.md)。

## 保留的 SubmitReady 后端

检查台已从网站移除。原有检查、规则和历史报告页面的书签会返回代码改写首页。后端接口和已有记录保留，详见 [API 文档](docs/API.md)。

## 架构

```mermaid
flowchart LR
    U["浏览器"] --> F["React + Vite / nginx"]
    F --> A["FastAPI"]
    A --> P["文件和改写参数校验"]
    P --> S["语法解析、风格改写和复核"]
    S --> B["原格式下载"]
    A --> R["规则服务"]
    A --> Z["安全解压"]
    Z --> C["确定性检查引擎"]
    C --> X["受控 Runner"]
    A --> D[("SQLite 报告历史")]
    A --> E["Template Explanation"]
```

改写工作台与提交检查共用 ZIP 路径和大小校验。提交检查台的模块说明见 [架构文档](docs/ARCHITECTURE.md)。

## 环境要求

- Python 3.11+（本机验证：3.12.10）
- Node.js 20+ 与 npm（前端锁文件也支持 pnpm）
- 可选：Docker Engine + Compose v2
- 本地运行使用 SQLite，不需要外部数据库、账号或 API Key

## Docker Compose 启动

```bash
docker compose up --build
```

访问 [代码改写首页](http://localhost:8080)。

停止并清理容器：

```bash
docker compose down --remove-orphans
```

Compose 将后端设为非 root、只读根文件系统、禁用额外 capabilities，并限制 CPU、内存和进程数。

## 单镜像分发

直接从源码构建并运行：

```bash
docker build -t submitready:local .
docker run --rm --name submitready -p 8080:8080 \
  -e SUBMITREADY_ALLOW_UNTRUSTED_EXECUTION=false \
  -v submitready-data:/data \
  submitready:local
```

也可以获取 GitHub Container Registry 镜像：

```bash
docker pull ghcr.io/teng78/submitready:latest
docker run --rm --name submitready -p 8080:8080 \
  -e SUBMITREADY_ALLOW_UNTRUSTED_EXECUTION=false \
  -v submitready-data:/data \
  ghcr.io/teng78/submitready:latest
```

打开 <http://localhost:8080>。停止前台容器使用 `Ctrl+C`；若使用后台模式，则运行 `docker stop submitready`。镜像使用非 root 用户，但单镜像运行命令本身不等同于任务级无网络沙箱；不要在公网实例开启不可信代码执行。

## 本地开发

后端终端：

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\python -m pip install -e ".[dev]"
# Linux/macOS: .venv/bin/python -m pip install -e ".[dev]"
python -m pip install -e ".[dev]"
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

前端终端：

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

打开 [本地工作台](http://127.0.0.1:5173)。后端接口文档见 [Swagger UI](http://127.0.0.1:8000/docs)。Vite 会把 `/api` 代理到 `127.0.0.1:8000`。必须从 `frontend/` 目录启动 Vite；从仓库根直接启动会找不到 `index.html`。

## 一键测试

先安装后端与前端依赖，然后任选一个入口：

```bash
python scripts/test_all.py
make test
```

Windows PowerShell：

```powershell
./scripts/test-all.ps1
```

如果已使用 pnpm 安装前端依赖，在后端虚拟环境中运行 `python scripts/test_all.py --skip-install`，可直接执行静态检查、测试、凭据扫描和生产构建。

## 原版检查 API 演示

应用已启动时可自动验证 API 路径：

```bash
python scripts/demo.py --base-url http://localhost:8080
```

仅生成/校验离线样例：

```bash
python scripts/demo.py
```

旧版界面演示归档在 [演示文档](docs/DEMO.md)。

## 规则配置

检查 API 使用 schema version 1 的 YAML 规则，内置示例位于 `examples/rules/`。模板下载和规则导入见 [API 文档](docs/API.md)，字段和命令限制见 [SPEC](docs/SPEC.md)。

## AI 功能与凭据

原检查台只启用 `TemplateExplanationProvider`，测试使用 `MockExplanationProvider`，不连接付费 LLM、不需要 API Key。核心检查全部是普通确定性代码。

因此 `.env.example` 只包含非秘密运行配置。项目不会要求用户把 Key 发到聊天、前端、数据库或日志。未来若增加真实 Provider，必须先实现 OS keyring/容器 secret 的录入、状态、更新和清除流程；仅把 Key 放入普通配置文件不满足本项目安全模型。

## 第三方依赖与许可证

项目自身采用 MIT License。主要直接依赖包括 FastAPI、Pydantic、SQLAlchemy、Uvicorn、PyYAML、Tree-sitter、React、React Router、Lucide、Vite、TypeScript、Vitest、pytest、Ruff 和 mypy；这些依赖分别采用 MIT、ISC、BSD 或 Apache-2.0 等开源许可证。完整的直接依赖、用途和许可证核对入口见 [第三方依赖说明](docs/DEPENDENCIES.md)。最终分发者仍应以锁文件和各依赖发布页中的许可证文件为准。

## 安全边界

- 上传、归档内容和规则一律视为不可信；验证失败默认拒绝。
- `ALLOW_UNTRUSTED_EXECUTION=false` 是默认值；此时构建/测试显示“跳过”。
- 受控 subprocess 有参数、环境、输出和超时边界，但不是完整沙箱，也不能保证 Windows 上阻断网络或所有子进程。
- Compose 的容器限制降低风险，应用内按运行创建 Docker 沙箱的 `DockerRunner` 仍只是接口。
- 公网演示保持 `SUBMITREADY_ALLOW_UNTRUSTED_EXECUTION=false`；不要用它执行陌生来源代码。

详见 [安全文档](docs/SECURITY.md)。

## 项目目录

```text
backend/        FastAPI、规则、解压、检查、Runner、SQLite、pytest
frontend/       React/TypeScript 代码改写工作台、Vitest
examples/       三份规则、七类项目、八个 ZIP 夹具
scripts/        测试、样例、演示、凭据扫描脚本
docker/         后端/前端镜像与 nginx 配置
docs/           规格、计划、过程、安全、演示与验证证据
.github/        GitHub Actions 质量门禁
```

## 常见问题

**为什么通过样例的构建/测试是“跳过”？**  
默认关闭不可信执行。这表示静态检查通过，不表示代码已在沙箱中运行。只对自己信任的项目设置 `SUBMITREADY_ALLOW_UNTRUSTED_EXECUTION=true`。

**上传后规则列表为空？**  
确认从仓库根启动 Compose，或后端工作目录为 `backend/`；也可设置 `SUBMITREADY_BUILTIN_RULES_DIR` 为 `examples/rules` 的绝对路径。

**Docker 启动失败？**  
先运行 `docker compose config`，确认 Compose v2 可用，并查看 [故障排查](docs/TROUBLESHOOTING.md)。

**是否会把项目发给 AI？**  
不会。本版本没有网络 LLM Provider；模板解释只读取本地、已截断和脱敏的错误摘要。

## 提交检查台原版文档索引

原项目演示地址为 [Render 实例](https://submitready.onrender.com)，线上版本取决于部署状态。免费实例闲置后可能休眠，SQLite 历史数据可能在重启或重新部署后丢失。课程交付的开发环境与冷读限制见原始记录。原版学生反思文档包含课程身份信息。

- [产品与工程规格](docs/SPEC.md)
- [实现计划](docs/PLAN.md)
- [规约形成过程](docs/SPEC_PROCESS.md)
- [架构](docs/ARCHITECTURE.md)
- [安全](docs/SECURITY.md)
- [API](docs/API.md)
- [演示](docs/DEMO.md)
- [冷启动报告](docs/COLD_START_REPORT.md)
- [开发日志](docs/AGENT_LOG.md)
- [本地 PR 替代记录](docs/PR_HISTORY.md)
- [第三方依赖与许可证](docs/DEPENDENCIES.md)
- [学生最终反思报告](docs/REFLECTION.md)
- [贡献指南](CONTRIBUTING.md)

## 已知限制

- 暂不改写公共函数名、跨文件符号和算法结构。压缩格式仅支持标准 ZIP。
- 检查请求同步执行，未实现后台队列和真实逐阶段进度流。
- subprocess 不是完整沙箱；应用内 DockerRunner 未实现。
- SQLite 适合单实例，不支持多副本共享状态。

## 许可证

MIT，见 [LICENSE](LICENSE)。
