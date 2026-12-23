import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lint} from './lint.js'
import {analyze,issueKey,parsePackageScripts} from './engine.js'
import {parseBaseline,encodeBaseline,fingerprints} from './portable.js'
import {markdown} from './report.js'

function fixture(t,files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agentlint-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  for(const [file,s] of Object.entries(files)){
    const p=path.join(dir,file)
    fs.mkdirSync(path.dirname(p),{recursive:true})
    fs.writeFileSync(p,s)
  }
  return dir
}
const cli=(...args)=>spawnSync(process.execPath,['cli.js',...args],{encoding:'utf8'})
test('browser and CLI baselines agree for Unicode, multiplicity and customized budgets',async t=>{
  const files={'AGENTS.md':'Use npm.\n避免修改生成文件。\n避免修改生成文件。\n',
    'CLAUDE.md':'Use pnpm.\n避免修改生成文件。\n避免修改生成文件。\n'}
  const dir=fixture(t,files)
  const scan=analyze(Object.entries(files).map(([file,text])=>({file,text})),5)
  const ids=await fingerprints(scan.issues.map(issueKey))
  const baseline=path.join(dir,'from-cli.json')
  const generated=cli(dir,'--write-baseline',baseline,'--max-tokens','5')
  assert.equal(generated.status,0,generated.stderr)
  const contents=fs.readFileSync(baseline,'utf8')
  assert.equal(encodeBaseline(ids),contents)
  assert.deepEqual(parseBaseline('\uFEFF'+contents),ids.slice().sort())
  assert.ok(ids.length>new Set(ids).size)
  assert.ok(!contents.includes('生成文件'))
  fs.writeFileSync(baseline,encodeBaseline(ids))
  assert.equal(cli(dir,'--strict','--baseline',baseline,'--max-tokens','5').status,0)
})
test('invalid data and stale browser work do not produce baseline snapshots',async()=>{
  for(const raw of ['null','{}','{}x','{"version":2,"findings":[]}','{"version":1,"findings":[5]}']){
    assert.throws(()=>parseBaseline(raw),/baseline/)
  }
  assert.deepEqual(parseBaseline(encodeBaseline([])),[])
  assert.equal(await fingerprints(['a'],globalThis.crypto.subtle,()=>false),null)
  await assert.rejects(fingerprints([],null),/unavailable/)
})
test('partial Markdown comparisons do not mark unmatched repository issues resolved',()=>{
  const r={...analyze([]),baseline:{known:0,new:0,resolved:8}}
  assert.match(markdown(r,false,true),/8 unmatched in this view/)
  assert.match(markdown(r,true,true),/本页未匹配 8 项/)
  assert.match(markdown(r,false),/8 resolved/)
})
test('offline playground embeds all assets and pins script and style hashes',t=>{
  const out=path.join(fixture(t,{}),'AgentLint.html')
  const built=spawnSync(process.execPath,['scripts/build-playground.mjs',out],{encoding:'utf8'})
  assert.equal(built.status,0,built.stderr)
  const page=fs.readFileSync(out,'utf8')
  assert.match(page,/src="data:image\/webp;base64,/)
  assert.match(page,/src="data:image\/svg\+xml;base64,/)
  assert.doesNotMatch(page,/<script[^>]+src=|(?:src|srcset)="(?!data:)|unsafe-inline/)
  for(const tag of ['style','script']){
    const [,source]=page.match(new RegExp('<'+tag+'[^>]*>([\\s\\S]+?)</'+tag+'>'))
    const hash=createHash('sha256').update(source).digest('base64')
    assert.ok(page.includes(tag+"-src 'sha256-"+hash+"'"))
  }
})
test('demo exercises all four files and every finding',()=>{
  const r=lint('demo',70)
  assert.equal(r.files.length,4)
  assert.deepEqual(r.counts,{duplicate:3,conflict:3,missing:2,length:1})
  assert.equal(r.issues.find(x=>x.kind==='duplicate').related.line,4)
})
test('one retained copy, savings computed from repeated lines',t=>{
  const dir=fixture(t,{'AGENTS.md':'Use npm\nUse npm\n'})
  const r=lint(dir)
  assert.equal(r.tokens,4)
  assert.deepEqual(r.potentialSavings,{tokens:2,percent:50})
})
test('skip fenced code, metadata, comments, dependencies and conditions',t=>{
  const dir=fixture(t,{'AGENTS.md':'---\nUse npm\n---\n# Use npm\n~~~\nUse npm\n~~~\n<!-- Use npm -->\nUse pnpm\nNever use pnpm when offline',
    'node_modules/foo/CLAUDE.md':'Use npm'})
  assert.deepEqual(lint(dir).issues,[])
})
test('nested references, fragments, URL encoding and imports',t=>{
  const dir=fixture(t,{'lib/CLAUDE.md':'@docs/ok.md\n[ok](../a%20b.md#title)\n[external](https://example.org)\n@docs/missing.md\nRead `./oops.md`\n`src/*.ts`',
    'docs/ok.md':'','a b.md':''})
  assert.deepEqual(lint(dir).issues.map(i=>i.line),[4,5])
})
test('Chinese and English directives with paired source lines',t=>{
  const r=lint(fixture(t,{'AGENTS.md':'- 必须运行测试。\n- 不要运行测试。\nDo not edit app.js\nEdit app.js\n**Edit app.js**.'}))
  assert.equal(r.counts.conflict,2)
  assert.equal(r.counts.duplicate,1)
  assert.equal(r.issues[0].related.line,1)
})
test('JSON, strict, report mode and usage errors',()=>{
  assert.equal(cli('demo').status,0)
  const result=cli('demo','--strict','--json')
  assert.equal(result.status,1)
  assert.equal(JSON.parse(result.stdout).counts.missing,2)
  assert.equal(cli('--max-tokens','0').status,2)
  assert.equal(cli('demo/docs','--strict').status,0)
  assert.match(cli('demo','--github').stdout,/::warning file=CLAUDE.md,line=4/)
})
test('empty scan has a defined savings rate',t=>{
  assert.equal(lint(fixture(t,{})).potentialSavings.percent,0)
})

test('Cursor and path-scoped Copilot rules, overrides, BOM and front matter',t=>{
  const dir=fixture(t,{
    'AGENTS.override.md':'Use npm',
    '.cursor/rules/ui/forms.mdc':'\ufeff---\ndescription: Form UI\nglobs: missing.css\n---\nUse pnpm.',
    '.cursor/rules/plain.md':'Use yarn',
    'unrelated/other.mdc':'Use yarn',
    '.github/instructions/web/test.instructions.md':'Use npm\nSee ./gone.md',
    'other.instructions.md':'Use yarn'
  })
  const r=lint(dir)
  assert.equal(r.files.length,3)
  assert.deepEqual(r.counts,{duplicate:1,conflict:1,missing:1,length:0})
  assert.equal(r.issues.find(i=>i.kind==='conflict').related.line,5)
})
test('baseline hides line shifts, retains extra copies and counts disappearing issues',t=>{
  const dir=fixture(t,{'AGENTS.md':'Use npm.\nUse npm.\nRead private-name.md'})
  const baseline=path.join(dir,'reviewed.json')
  assert.equal(cli(dir,'--write-baseline',baseline).status,0)
  const saved=fs.readFileSync(baseline,'utf8')
  assert.doesNotMatch(saved,/npm|private-name|AGENTS\.md/)
  assert.equal(JSON.parse(saved).findings.length,2)
  fs.writeFileSync(path.join(dir,'AGENTS.md'),'\nUse npm.\nUse npm.\nRead private-name.md')
  const clean=cli(dir,'--baseline',baseline,'--strict','--json')
  assert.equal(clean.status,0)
  assert.deepEqual(JSON.parse(clean.stdout).baseline,{known:2,new:0,resolved:0})
  fs.writeFileSync(path.join(dir,'AGENTS.md'),'\nUse npm.\nUse npm.\nUse npm.')
  const result=cli(dir,'--baseline',baseline,'--strict','--json')
  assert.equal(result.status,1)
  const report=JSON.parse(result.stdout)
  assert.deepEqual(report.baseline,{known:1,new:1,resolved:1})
  assert.equal(report.issues[0].line,4)
  assert.equal(report.counts.duplicate,1)
  const action=cli(dir,'--baseline',baseline,'--github')
  assert.equal(action.stdout.match(/::warning /g).length,1)
  assert.match(action.stdout,/file=AGENTS.md,line=4/)
})
test('malformed baselines fail closed and existing files stay untouched',t=>{
  const dir=fixture(t,{'AGENTS.md':'Use npm.'})
  const file=path.join(dir,'AGENTS.md')
  assert.equal(cli(dir,'--write-baseline',file).status,2)
  assert.equal(fs.readFileSync(file,'utf8'),'Use npm.')
  assert.equal(cli(dir,'--baseline',file,'--write-baseline','other').status,2)
  assert.equal(cli(dir,'--baseline',path.join(dir,'missing')).status,2)
  for(const body of ['{','null','{"version":2,"findings":[]}','{"version":1,"findings":["not a digest"]}']){
    const bad=path.join(dir,'bad.json')
    fs.writeFileSync(bad,body)
    assert.equal(cli(dir,'--baseline',bad).status,2)
  }
})
test('a new file with a copy of an existing rule is reported independently',t=>{
  const dir=fixture(t,{'AGENTS.md':'Use npm.\nUse npm.'})
  const base=path.join(dir,'report.json')
  assert.equal(cli(dir,'--write-baseline',base).status,0)
  fs.writeFileSync(path.join(dir,'CLAUDE.md'),'Use npm.')
  const report=JSON.parse(cli(dir,'--json','--baseline',base).stdout)
  assert.equal(report.issues.length,1)
  assert.equal(report.issues[0].file,'CLAUDE.md')
})

test('target checks root and ancestor rules without comparing sibling projects',t=>{
  const root=fixture(t,{
    'AGENTS.md':'Run tests.',
    '.cursor/rules/ui/forms.mdc':'Read docs/setup.md',
    '.github/copilot-instructions.md':'Use the team guide.',
    '.github/actions/other/AGENTS.md':'Use yarn.',
    'docs/setup.md':'ok',
    'apps/web/CLAUDE.md':'Use npm.',
    'apps/web/.github/instructions/ts/lang.instructions.md':'Run tests.',
    'apps/web/src/AGENTS.override.md':'Never run tests.',
    'apps/web/src/index.ts':'',
    'apps/web/src/child/AGENTS.md':'Use bun.',
    'apps/web-extra/.cursor/rules/other.mdc':'Use pnpm.'
  })
  const scoped=lint(root,2000,'apps/web/src/index.ts')
  assert.deepEqual(scoped.files.map(f=>f.file),[
    '.cursor/rules/ui/forms.mdc','.github/copilot-instructions.md','AGENTS.md',
    'apps/web/.github/instructions/ts/lang.instructions.md','apps/web/CLAUDE.md','apps/web/src/AGENTS.override.md'
  ])
  assert.deepEqual(scoped.counts,{duplicate:1,conflict:1,missing:0,length:0})
  assert.deepEqual(scoped,lint(root,2000,'apps/web/src'))
  assert.equal(lint(root,2000,'.').files.length,3)
  assert.equal(lint(root).files.length,9)
  const out=cli(root,'--target','apps/web','--json')
  assert.equal(out.status,0)
  assert.equal(JSON.parse(out.stdout).counts.conflict,0)
})
test('invalid targets fail explicitly and cannot silently fall back to the full scan',t=>{
  const root=fixture(t,{'AGENTS.md':'Run tests','node_modules/foo/CLAUDE.md':'Hi'})
  for(const target of ['','..','absent.js',root,'node_modules/foo']){
    assert.equal(cli(root,'--target',target).status,2,target)
  }
})
test('target rejects linked directories',t=>{
  const root=fixture(t,{'sub/AGENTS.md':'Run tests'})
  fs.symlinkSync(path.join(root,'sub'),path.join(root,'link'),process.platform==='win32'?'junction':'dir')
  assert.throws(()=>lint(root,2000,'link'),/symlink/)
})
test('redaction applies after baseline matching and covers each output format',t=>{
  const root=fixture(t,{'AGENTS.md':'Run internal-thing.\nRun internal-thing.'})
  const baseline=path.join(root,'review.json')
  const initial=cli(root,'--redact','--write-baseline',baseline)
  assert.equal(initial.status,0)
  assert.doesNotMatch(initial.stdout,/internal-thing/)
  fs.appendFileSync(path.join(root,'AGENTS.md'),'\nRead `secret-doc.md`.')
  for(const args of [[],['--github'],['--json'],['--markdown']]){
    const result=cli(root,'--strict','--baseline',baseline,'--redact',...args)
    assert.equal(result.status,1)
    assert.doesNotMatch(result.stdout,/internal-thing|secret-doc/)
    assert.match(result.stdout,/AGENTS\.md/)
    assert.match(result.stdout,/\[redacted\]/)
    if(args[0]==='--json')assert.deepEqual(JSON.parse(result.stdout).baseline,{known:1,new:1,resolved:0})
    if(args[0]==='--markdown')assert.match(result.stdout,/1 new · 1 known · 0 resolved/)
  }
})
test('Markdown quotes locations and excerpts, handles a clean scan and rejects mixed formats',t=>{
  const dir=fixture(t,{'AGENTS.md':'Read [notes](a%60b.md)'})
  const md=cli(dir,'--markdown')
  assert.equal(md.status,0)
  assert.match(md.stdout,/\*\*missing\*\* ` AGENTS\.md:1 ` — `` a`b\.md ``/)
  assert.match(cli('demo/docs','--markdown').stdout,/No supported instruction files/)
  assert.equal(cli(dir,'--markdown','--github').status,2)
  assert.equal(cli(dir,'--markdown','--json').status,2)
})

test('opt-in scripts use each instruction file’s nearest package without running commands',t=>{
  const dir=fixture(t,{
    'package.json':JSON.stringify({scripts:{build:'some private body',lint:'node --version'}}),
    'AGENTS.md':'Use `npm run build` and `pnpm run test:unit`.',
    'web/package.json':JSON.stringify({scripts:{'test:unit':'test'}}),
    'web/nested/CLAUDE.md':'执行 pnpm run test:unit。\nRun `npm run lint -- --fix`.',
    'web/.cursor/rules/code.mdc':'~~~bash\n$ npm run-script build\n~~~'
  })
  assert.equal(lint(dir).counts.script,undefined)
  const r=lint(dir,2000,undefined,true)
  assert.deepEqual(r.scripts,{checked:5,unverified:0})
  assert.equal(r.counts.script,3)
  assert.deepEqual(r.issues.map(i=>[i.file,i.line,i.message]),[
    ['AGENTS.md',1,'pnpm run test:unit → package.json'],
    ['web/.cursor/rules/code.mdc',2,'npm run-script build → web/package.json'],
    ['web/nested/CLAUDE.md',2,'npm run lint → web/package.json']
  ])
  assert.doesNotMatch(JSON.stringify(r),/private body|--fix/)
  assert.equal(lint(dir,2000,'.',true).counts.script,1)
})

test('script references ignore prose examples, front matter, comments, optional and workspace commands',()=>{
  const text=[
    '---','example: `npm run missing`','---',
    '<!-- npm run hidden -->','> npm run old','Do not run `npm run reset`.',
    'npm run env','npm run missing --if-present','pnpm run abc --filter docs',
    'npm run build -w app','npm run build --prefix web','npm run $TASK',
    'pnpm -r run x','pnpm run /^test/','cd web && npm run build',
    '```js','npm run ignored','```','~~~shell','npm run one && pnpm run two','~~~',
    'Run `npm run build -- --workspace spinner`.'
  ].join('\n')
  const r=analyze([{file:'AGENTS.md',text}],2000,null,()=>parsePackageScripts('{}'))
  assert.deepEqual(r.scripts,{checked:3,unverified:0})
  assert.deepEqual(r.issues.filter(i=>i.kind==='script').map(i=>i.message),
    ['npm run one → package.json','pnpm run two → package.json','npm run build → package.json'])
})

test('missing manifests are counted without claiming failure and lookup stays inside the scan root',t=>{
  const parent=fixture(t,{'package.json':'{}','app/AGENTS.md':'npm run verify'})
  const r=lint(path.join(parent,'app'),2000,undefined,true)
  assert.deepEqual(r.scripts,{checked:0,unverified:1})
  assert.equal(r.issues.length,0)
  assert.match(markdown(r),/1 without a local manifest/)
})

test('invalid package files keep their contents out of diagnostics and opt-out scans',t=>{
  const dir=fixture(t,{'AGENTS.md':'Run npm run verify.','package.json':'{private input'})
  assert.equal(cli(dir,'--strict').status,0)
  const failed=cli(dir,'--scripts')
  assert.equal(failed.status,2)
  assert.match(failed.stderr,/package.json/)
  assert.doesNotMatch(failed.stderr,/private input/)
  const pkg=parsePackageScripts('\uFEFF{"scripts":{"constructor":"anything"}}')
  assert.deepEqual([...pkg.names],['constructor'])
  for(const bad of ['null','[]','{"scripts":null}','{"scripts":{"bad":true}}']){
    assert.throws(()=>parsePackageScripts(bad),/package/)
  }
})

test('CLI, Markdown, annotations, redaction and baselines agree on script findings',t=>{
  const dir=fixture(t,{'AGENTS.md':'Run `npm run verify`.','package.json':'{"scripts":{"test":"npm -v"}}'})
  const args=[dir,'--scripts','--strict']
  const name=path.join(dir,'reviewed.json')
  const first=cli(...args,'--write-baseline',name,'--json')
  assert.equal(first.status,1)
  assert.equal(JSON.parse(first.stdout).counts.script,1)
  assert.doesNotMatch(fs.readFileSync(name,'utf8'),/verify|scripts/)
  assert.equal(cli(...args,'--baseline',name).status,0)
  assert.match(cli(...args,'--github').stdout,/warning file=AGENTS.md,line=1,title=AgentLint script::npm run verify/)
  const safe=cli(...args,'--markdown','--redact')
  assert.match(safe.stdout,/\[redacted\]/)
  assert.doesNotMatch(safe.stdout,/verify/)
  fs.writeFileSync(path.join(dir,'package.json'),'{"scripts":{"verify":"npm -v"}}')
  assert.equal(cli(...args).status,0)
})
