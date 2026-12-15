import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawnSync} from 'node:child_process'
import {lint} from './lint.js'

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
