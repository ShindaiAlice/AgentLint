# AgentLint Rules

Find undeclared npm scripts, stale paths, repeated instructions and contradictory directives before they reach a coding assistant. Runs locally with Node.js 20+, no dependencies, model calls or telemetry.

[Try the playground](https://shindaialice.github.io/AgentLint/) · [Offline HTML](https://github.com/ShindaiAlice/AgentLint/releases/latest/download/AgentLint.html) · [简体中文](README.zh-CN.md) · [Sample rules](demo) · [GitHub Action](action.yml) · [Demo · 中文](https://github.com/ShindaiAlice/AgentLint/releases/download/v0.7.0/AgentLint-zh.mp4)

**Already have hundreds of warnings?** Review them once, save a baseline and fail only on new findings. Try **Set baseline** in the playground, then repeat one line. Select the finding to jump to it. The playground runs the same text checks in your tab. File references require the CLI.

[![AgentLint comparing two instruction files with one duplicate and two conflicts](docs/playground.png)](https://shindaialice.github.io/AgentLint/)

## Does that script still exist?

[Try the package example](https://shindaialice.github.io/AgentLint/?lang=en&example=scripts). The fourth line says to run `npm run verify`, but the example only defines `build`, `lint` and `test`. Select the finding to jump to the line. In your own project, check what the intended task should do before editing the rule.

~~~sh
node cli.js path/to/project --scripts --strict
node cli.js path/to/project --target apps/web --scripts --json
~~~

- The optional check recognizes literal [npm run](https://docs.npmjs.com/cli/v11/commands/npm-run/) and [pnpm run](https://pnpm.io/cli/run) commands, including `run-script`, in inline code, standalone instructions, shell fences and unlabelled fences. It checks script names only and never executes a command. A script can still fail for other reasons.
- Each instruction file uses its nearest package.json at or below the scan root. Missing manifests count as unverified references. A symlink stops the lookup. Invalid manifests used for a check produce an input error. The browser accepts one optional root package.json up to 1 MiB. [Screenshot](docs/scripts.png)
- Use simple literal names. Directory changes, dynamic names, workspace flags and optional commands such as `npm run build --if-present` are outside this check. There is no shell interpreter or workspace expansion.
- Script checks are off by default. Use the same setting when writing and reading a baseline. Add `scripts: 'true'` to the action to enable the check. Run `node scripts/packages.cjs` with Playwright Core to exercise the offline HTML and CLI together.

## In the browser

Paste instructions or use the import buttons to open two UTF-8 text files up to 1 MiB each. Each editor shows estimated token use against a 2,000-token budget. **Focus** hides the illustration and expands the editors.

Filter by issue type, then select either file and line number beneath a finding. Try `AGENTS.md:1` and `CLAUDE.md:1` on the first conflict to compare the two instructions. The editor highlights the line number and selects the source text.

Files stay in the current tab. The list displays up to 100 results. Markdown includes every finding under the current baseline, regardless of the active filter. Excerpts are hidden by default.

[Download the standalone page](https://github.com/ShindaiAlice/AgentLint/releases/latest/download/AgentLint.html) and open it offline in a browser, or run `npm run build:playground -- AgentLint.html` from the source directory to build it yourself.

### Move a baseline between the browser and CLI

1. Open the root `AGENTS.md` and `CLAUDE.md`. Choose **Baseline file** to match your CLI `--max-tokens` setting. The default is 2,000 per file.
2. **Save JSON** captures all findings. With an active baseline it saves the original snapshot so recent changes stay visible. Clear that baseline before taking a fresh snapshot.
3. Run `node cli.js path/to/project --baseline agentlint-baseline.json --strict` against the same project. To go the other way, select **Load JSON** and choose the file created by `--write-baseline`. The browser accepts version 1 JSON up to 8 MiB.
4. Imported entries from other files or filesystem checks can be absent in this view. The browser and exported report call them *unmatched*. Check the original repository with the CLI to verify fixes.

The file stores only the version and finding fingerprints. Set the budget separately. Use the HTTPS site or offline HTML for local Web Crypto support. With `playwright-core` and a local browser installed, run `node scripts/transfer.cjs` to verify both directions. Set `BROWSER_CHANNEL` for a different Chromium channel.

## Try it

From the source directory run `npm run demo` or `node cli.js path/to/project`. For the bundled example with a deliberately low 70-token limit:

~~~text
Duplicate rules         3
Possible conflicts      3
Missing references      2
Over budget             1
Estimated context       141 tokens
Potential savings       16% (~23 tokens)

[conflict] CLAUDE.md:1  Use npm ↔ Use pnpm [see .github/copilot-instructions.md:4]
[missing] CLAUDE.md:4  docs/old.md
~~~

## Install in a repository

The npm name `agentlint` belongs to another project. Install this package locally **before** running the short command.

~~~sh
npm install -D https://github.com/ShindaiAlice/AgentLint/releases/download/v0.7.0/agentlint-rules-0.7.0.tgz
npx agentlint
npx agentlint --strict --max-tokens 1500
npx agentlint --json
~~~

| Option | Behavior |
| --- | --- |
| directory | Scan here recursively, default current folder |
| --max-tokens N | Per-file budget, default 2000 |
| --strict | Exit 1 on findings. Otherwise a completed scan exits 0. Errors exit 2. |
| --target PATH | Scan only the directory chain leading to an existing file or directory |
| --markdown | Write a Markdown summary to stdout |
| --redact | Replace diagnostic text across all formats after baseline comparison |
| --json | Machine-readable files, estimates and diagnostics |
| --github | Workflow warnings with relative paths and line numbers |
| --write-baseline FILE | Create a new fingerprint file and show the full scan. Refuses to overwrite. |
| --baseline FILE | Show only new findings. Combine with --strict to gate a pull request. |

## Check one workspace

If a frontend uses pnpm and a sibling service uses npm, inspect the rules on one path. Substitute an existing file or directory.

~~~sh
npx --offline agentlint --target apps/web/src/main.ts --strict
npx --offline agentlint --target apps/web --markdown --redact > review.md
~~~

`--target` is relative to the scan root. It includes the containing directory of a file (or the named directory itself) and ancestors up to the root. It skips siblings and descendants, rejects symlinks and includes the Cursor and Copilot collections attached to those directories. It does not evaluate tool-specific globs or precedence. Keep a separate baseline for each target. Omit the flag for a recursive scan.

Use `--redact` to hide diagnostic messages, including missing link targets. File paths, line numbers, issue kinds and statistics stay visible. The [playground](https://shindaialice.github.io/AgentLint/) exports the full Markdown report with excerpts hidden by default. The CLI includes excerpts unless you request redaction.

## Adopt gradually

~~~sh
npx --offline agentlint --write-baseline .agentlint-baseline.json
npx --offline agentlint --baseline .agentlint-baseline.json --strict
~~~

Review the first report and commit the baseline alongside the rules. Keep the scan root and token budget consistent. Paths are relative to your shell for baseline files, and to the scan root for diagnostics. The baseline stores a version and SHA-256 hashes of each finding's kind, path, message and related path. It omits line numbers and raw excerpts. Multiple copies are counted separately. Hashes are not secret storage.

With a baseline, `issues` and `counts` cover new findings. `baseline` reports new, known and resolved counts. Token estimates still cover every file. Recreate the baseline under a new name after reviewing fixes and replace the old file to retire resolved entries. Otherwise a returning issue could match an old entry.

## GitHub Actions

After installing the package and making the dependency available to CI, run `npx --offline agentlint --github --strict` after checkout and dependency installation. Alternatively use this versioned action after checkout and Node setup:

~~~yaml
- uses: ShindaiAlice/AgentLint@v0.7.0
  with:
    strict: 'true'
    scripts: 'true'
    max-tokens: '2000'
    redact: 'true'
    # target: apps/web  # optional
    baseline: .agentlint-baseline.json # omit for a full check
~~~

When vendoring the action copy `action.yml`, `lint.js`, `engine.js`, `report.js`, `baseline.js`, `portable.js`, `cli.js`, `package.json` and `LICENSE`. The demo contains intentional findings. See [CI](.github/workflows/test.yml) for a package smoke test. Reports include rule excerpts, so choose log visibility appropriately.

## Interpretation

- Reads AGENTS.md, CLAUDE.md, .cursorrules and .github/copilot-instructions.md, including nested folders. Also reads AGENTS.override.md, .cursor/rules/**/*.mdc and .github/instructions/**/*.instructions.md. Skips symlinks and common build/dependency directories.
- Checks individual non-heading lines outside fenced examples, comments, front matter, blockquotes and tables. Removes list prefixes, simple emphasis, backticks, repeated whitespace and terminal punctuation before case-sensitive comparison.
- Flags opposite English or Chinese directives with matching actions and different package manager choices. Some conditions are skipped. No semantic inference, instruction inheritance or precedence resolution. Different scopes may intentionally disagree.
- Checks local Markdown links, inline code paths, @ imports and common plain file paths. Relative paths try the file directory then project root, explicit ./ and ../ use the file directory. Leading / uses the project root. External links, globs and paths outside the root are ignored. Dynamic and unusual paths may be misclassified.
- Counts the full files, including examples. Each character above U+00FF counts as one token, others as a quarter. File totals round up. Savings count repeated lines after their first occurrence across the scan. This is a text estimate, not a measured model cost. Separate tools may load different files. Review scope before removing anything.

Run `npm test`. [MIT license for the code](LICENSE) · [Artwork credits and permissions](docs/ARTWORK.md)
