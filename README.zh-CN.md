# AgentLint Rules

[在线试用](https://shindaialice.github.io/AgentLint/?lang=zh) · [下载离线检查器](https://github.com/ShindaiAlice/AgentLint/releases/latest/download/AgentLint.html) · [命令行安装包](https://github.com/ShindaiAlice/AgentLint/releases/latest) · [English](README.md) · [中文操作演示](https://github.com/ShindaiAlice/AgentLint/releases/download/v0.7.0/AgentLint-zh.mp4)

**老项目接入 CI，只拦新增问题。** 打开试用页，点「设为基线」，再重复一行规则。点击新增问题可以跳到对应行。网页和 CLI 使用同一个文本检查引擎。文件路径需要在本地使用 CLI 检查。

[![AgentLint 在两份规则中发现两处冲突和一处重复](docs/playground-zh.png)](https://shindaialice.github.io/AgentLint/?lang=zh)

## 规则里说的脚本还在吗？

[打开脚本示例](https://shindaialice.github.io/AgentLint/?lang=zh&example=scripts)。AGENTS.md 第四行要求执行 `npm run verify`，示例清单只声明了 `build`、`lint` 和 `test`。点「未声明的脚本」即可定位原句。修改真实项目的规则前，请先核对原来要完成的任务。

~~~sh
node cli.js path/to/project --scripts --strict
node cli.js path/to/project --target apps/web --scripts --json
~~~

- 选填检查支持 [npm run](https://docs.npmjs.com/cli/v11/commands/npm-run/) 和 [pnpm run](https://pnpm.io/cli/run) 及其 `run-script` 写法。在行内代码、单独指令、命令行代码块和未标语言的代码块中匹配。只看脚本名，不执行命令，也不验证脚本能否成功运行。
- CLI 从每份规则所在目录向上查找最近的 package.json，最多到扫描根目录。找不到清单的命令计入「未核对」，遇到符号链接就停止查找。用到的清单格式错误时返回 2。网页可导入一份根目录下的 UTF-8 package.json，上限 1 MiB。[查看界面](docs/scripts-zh.png)
- 适合显式写出的简单脚本名。复杂的工作目录切换、变量、指定工作区和带 `--if-present` 的可选命令不在检查范围内。
- 默认关闭脚本检查。创建和读取基线时请保持相同设置。在 GitHub Action 中加 `scripts: 'true'` 即可启用。安装 Playwright Core 后可运行 `node scripts/packages.cjs` 验证离线页面与 CLI 的结果。

## 在浏览器里检查

把两份指令粘贴进编辑框，或点文件名旁的导入按钮选择 UTF-8 文本文件（每份最大 1 MiB）。文件名旁显示估算的 token 用量，每份文件的默认预算为 2,000。点击「专注模式」可收起插画并扩大编辑区。

先选「冲突」或「重复」，再点结果下方的文件名和行号。试试第一条冲突里的 `AGENTS.md:1` 和 `CLAUDE.md:1`，两次点击就能对照原句。行号与选中的文字会同时高亮。

文件在当前标签页内处理。列表最多显示 100 项，下载的 Markdown 包含当前基线下的所有问题，界面筛选不影响导出。导出默认隐藏原文。[单文件版](https://github.com/ShindaiAlice/AgentLint/releases/latest/download/AgentLint.html)下载后双击即可断网使用。要自行打包，在源码目录运行 `npm run build:playground -- AgentLint.html`。

### 网页与命令行共用基线

1. 在网页中打开根目录的 `AGENTS.md` 与 `CLAUDE.md`。点 **基线文件**，把每份文件的预算调成与命令行 `--max-tokens` 相同的数值，默认 2000。
2. 点 **下载 JSON** 保存全部问题的指纹。如果已经设置或导入基线，下载的是原快照。要把当前修改纳入新基线，先点「取消基线」，再下载。
3. 在同一项目中运行 `node cli.js path/to/project --baseline agentlint-baseline.json --strict`。反过来也可以把 CLI 通过 `--write-baseline` 生成的文件载入网页，支持 8 MiB 以内的版本 1 JSON。
4. 浏览器只检查这两个文件的文本。CLI 从其他文件或路径检查中得到的记录可能在这里没有对应项，因此导入后会显示「本页未匹配」。请在原项目里运行 CLI 确认是否解决。

文件只存版本和问题指纹，预算需要另设。网页端用浏览器自带的 Web Crypto 在本机计算指纹，请使用 HTTPS 页面或离线版。可用已安装的 `playwright-core` 和 Edge 执行 `node scripts/transfer.cjs` 验证双向交换。

## 快速试用

无需模型、密钥或运行时依赖。用 Node.js 20 及以上版本在本地检查 AI 编程规则，默认只读。仅在明确要求创建基线时写入指定的新文件。

在源码目录执行 `npm run demo` 查看带问题的四文件示例，或用 `node cli.js 目标项目目录` 扫描自己的代码库。

npm 上的 `agentlint` 已属于另一个项目。请先在目标项目安装 GitHub Release 中的包，再运行短命令。

~~~sh
npm install -D https://github.com/ShindaiAlice/AgentLint/releases/download/v0.7.0/agentlint-rules-0.7.0.tgz
npx agentlint
npx agentlint --max-tokens 1500 --strict
npx agentlint --json
~~~

也可以在源码目录使用 `npm pack` 自行打包。

## 只比较一个子项目的规则

同一个仓库里，前端用 pnpm，服务端用 npm，分开检查可以减少无关的冲突。把下面的路径换成已存在的文件或目录。

~~~sh
npx --offline agentlint --target apps/web/src/main.ts --strict
npx --offline agentlint --target apps/web --markdown --redact > review.md
~~~

`--target` 相对于扫描根目录。检查文件所在目录（或指定目录）及其各级父目录，直到扫描根目录。不会继续向下扫描子项目、进入同级项目或跟随符号链接。沿途目录里的 Cursor 和 Copilot 规则会一起检查，未解析它们的 glob 条件和覆盖优先级。省略 `--target` 时保持原来的全量递归扫描。为每个目标分别维护基线。

`--markdown` 输出 Markdown，可和 `--strict` 及基线搭配。`--redact` 隐藏问题正文和失效链接的目标，报告仍保留规则文件路径、行号、问题类型及统计数字。命令行默认显示原文。[在线版](https://shindaialice.github.io/AgentLint/?lang=zh)下载 Markdown 默认勾选「导出时隐藏原文」，网页上的文本仍可见。

## 只报告新增问题

~~~sh
npx --offline agentlint --write-baseline .agentlint-baseline.json
npx --offline agentlint --baseline .agentlint-baseline.json --strict
~~~

第一次会输出完整报告并新建基线，已有文件不会被覆盖。审核后把基线提交到仓库，后续保持相同的扫描目录和预算。基线路径相对运行命令的目录。指纹根据问题类型、文件、消息和对照文件计算，文件里不保存原文或行号。移动行号不会重新报警，再加一份重复规则会报警。摘要不能用来保护秘密。

比较时，`issues` 和 `counts` 仅包含新增项，`baseline` 分别给出新增、已知、已解决数量。token 统计仍包含所有文件。修复后请用新文件名生成基线，检查差异后替换旧版，以免旧问题重新出现时被忽略。

## 如何读报告

检查当前目录和子目录中的 AGENTS.md、CLAUDE.md、.cursorrules、.github/copilot-instructions.md。还支持 AGENTS.override.md、.cursor/rules/**/*.mdc 和 .github/instructions/**/*.instructions.md。跳过符号链接、常见依赖和构建目录。报告会给出文件和行号，重复或冲突时还标出对照位置。

- 重复规则按行比较，忽略列表标记、简单强调、反引号、连续空白和句末标点，保留大小写。围栏代码、标题、表格、引文和注释等不参与规则比较。
- 可疑冲突只匹配部分中英文正反指令和包管理器选择，例如 Use npm 与 Use pnpm。不同目录或工具可能有意采用不同要求，程序不推断继承关系。
- 文件引用包括本地 Markdown 链接、行内代码路径、@ 导入和常见纯文本路径。普通相对路径先按规则文件所在目录，再按项目根目录查找。显式 ./ 和 ../ 只相对当前文件，/ 从项目根目录开始。忽略外链、通配符和项目外路径。
- 每个文件默认预算 2,000 tokens，可用 `--max-tokens` 修改。全文计入估算，U+00FF 以上字符按 1 token，其他字符按 0.25 token，每个文件向上取整。
- 可节省比例仅计算首次出现以外的重复行。各工具实际加载范围可能不同，不能据此推算费用或直接删规则。

## 持续集成

默认只报告。`--strict` 在有问题时返回 1，正常返回 0，参数或读取错误返回 2。`--json` 输出结构化结果，`--github` 输出 GitHub 行级标注。报告包含规则片段，注意日志可见性。

在已安装本包的 CI 中运行 `npx --offline agentlint --github --strict`。也可以在检出代码并配置 Node.js 20 以上版本后直接使用以下步骤。

~~~yaml
- uses: ShindaiAlice/AgentLint@v0.7.0
  with:
    strict: 'true'
    scripts: 'true'
    max-tokens: '2000'
    redact: 'true'
    # target: apps/web  # 按需填写
    baseline: .agentlint-baseline.json # 全量检查时省略
~~~

[自动化测试](.github/workflows/test.yml) · [英文说明](README.md) · [代码许可 MIT](LICENSE) · [插画说明](docs/ARTWORK.md)
