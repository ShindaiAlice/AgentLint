# AgentLint Rules

Find stale paths, repeated instructions and contradictory directives before they reach a coding assistant. Runs locally with Node.js 20+, no dependencies, model calls, telemetry or edits.

[简体中文](README.zh-CN.md) · [Sample rules](demo) · [GitHub Action](action.yml)

## Try it

From the source directory run `npm run demo` or `node cli.js path/to/project`. For the bundled example with a deliberately low 70-token limit:

~~~text
Duplicate rules         3
Possible conflicts      3
Missing references      2
Over budget             1
Estimated context       142 tokens
Potential savings       16% (~23 tokens)

[conflict] CLAUDE.md:1  Use npm ↔ Use pnpm [see .github/copilot-instructions.md:4]
[missing] CLAUDE.md:4  docs/old.md
~~~

## Install in a repository

The npm name `agentlint` belongs to another project. Install this package locally **before** running the short command.

~~~sh
npm install -D https://github.com/ShindaiAlice/AgentLint/releases/download/v0.1.0/agentlint-rules-0.1.0.tgz
npx agentlint
npx agentlint --strict --max-tokens 1500
npx agentlint --json
~~~

| Option | Behavior |
| --- | --- |
| directory | Scan here recursively, default current folder |
| --max-tokens N | Per-file budget, default 2000 |
| --strict | Exit 1 on findings. Otherwise a completed scan exits 0. Errors exit 2. |
| --json | Machine-readable files, estimates and diagnostics |
| --github | Workflow warnings with relative paths and line numbers |

## GitHub Actions

After installing the package and making the dependency available to CI, run `npx --offline agentlint --github --strict` after checkout and dependency installation. Alternatively use this versioned action after checkout and Node setup:

~~~yaml
- uses: ShindaiAlice/AgentLint@v0.1.0
  with:
    strict: 'true'
    max-tokens: '2000'
~~~

When vendoring the action copy only `action.yml`, `lint.js`, `cli.js`, `package.json` and `LICENSE`. The demo contains intentional findings. See [CI](.github/workflows/test.yml) for a package smoke test. Reports include rule excerpts, so choose log visibility appropriately.

## Interpretation

- Reads AGENTS.md, CLAUDE.md, .cursorrules and .github/copilot-instructions.md, including nested folders. Skips symlinks and common build/dependency directories.
- Checks individual non-heading lines outside fenced examples, comments, front matter, blockquotes and tables. Removes list prefixes, simple emphasis, backticks, repeated whitespace and terminal punctuation before case-sensitive comparison.
- Flags opposite English or Chinese directives with matching actions and different package manager choices. Some conditions are skipped. No semantic inference, instruction inheritance or precedence resolution. Different scopes may intentionally disagree.
- Checks local Markdown links, inline code paths, @ imports and common plain file paths. Relative paths try the file directory then project root, explicit ./ and ../ use the file directory. Leading / uses the project root. External links, globs and paths outside the root are ignored. Dynamic and unusual paths may be misclassified.
- Counts the full files, including examples. Each character above U+00FF counts as one token, others as a quarter. File totals round up. Savings count repeated lines after their first occurrence across the scan. This is a text estimate, not a measured model cost. Separate tools may load different files. Review scope before removing anything.

Run `npm test`. MIT licensed.
