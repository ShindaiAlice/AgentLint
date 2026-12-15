# AgentLint Rules

无需模型、密钥或运行时依赖。用 Node.js 20 及以上版本在本地检查 AI 编程规则，只读扫描，不会修改项目。

## 快速试用

在源码目录执行 `npm run demo` 查看带问题的四文件示例，或用 `node cli.js 目标项目目录` 扫描自己的代码库。

npm 上的 `agentlint` 已属于另一个项目。请先在目标项目安装 GitHub Release 中的包，再运行短命令。

~~~sh
npm install -D https://github.com/ShindaiAlice/AgentLint/releases/download/v0.1.0/agentlint-rules-0.1.0.tgz
npx agentlint
npx agentlint --max-tokens 1500 --strict
npx agentlint --json
~~~

也可以在源码目录使用 `npm pack` 自行打包。

## 如何读报告

检查当前目录和子目录中的 AGENTS.md、CLAUDE.md、.cursorrules、.github/copilot-instructions.md。跳过符号链接、常见依赖和构建目录。报告会给出文件和行号，重复或冲突时还标出对照位置。

- 重复规则按行比较，忽略列表标记、简单强调、反引号、连续空白和句末标点，保留大小写。围栏代码、标题、表格、引文和注释等不参与规则比较。
- 可疑冲突只匹配部分中英文正反指令和包管理器选择，例如 Use npm 与 Use pnpm。不同目录或工具可能有意采用不同要求，程序不推断继承关系。
- 文件引用包括本地 Markdown 链接、行内代码路径、@ 导入和常见纯文本路径。普通相对路径先按规则文件所在目录，再按项目根目录查找。显式 ./ 和 ../ 只相对当前文件，/ 从项目根目录开始。忽略外链、通配符和项目外路径。
- 每个文件默认预算 2,000 tokens，可用 `--max-tokens` 修改。全文计入估算，U+00FF 以上字符按 1 token，其他字符按 0.25 token，每个文件向上取整。
- 可节省比例仅计算首次出现以外的重复行。各工具实际加载范围可能不同，不能据此推算费用或直接删规则。

## 持续集成

默认只报告。`--strict` 在有问题时返回 1，正常返回 0，参数或读取错误返回 2。`--json` 输出结构化结果，`--github` 输出 GitHub 行级标注。报告包含规则片段，注意日志可见性。

在已安装本包的 CI 中运行 `npx --offline agentlint --github --strict`。也可以在检出代码并配置 Node.js 20 以上版本后直接使用以下步骤。

~~~yaml
- uses: ShindaiAlice/AgentLint@v0.1.0
  with:
    strict: 'true'
    max-tokens: '2000'
~~~

[自动化测试](.github/workflows/test.yml) · [英文说明](README.md) · [MIT 许可](LICENSE)
