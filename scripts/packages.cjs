'use strict'
// Compare findings and baseline bytes produced by the two interfaces.
const {chromium}=require('playwright-core')
const {spawnSync}=require('node:child_process')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')

async function main(){
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'agentlint-scripts-'))
  const channel=process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chrome')
  const browser=await chromium.launch({channel})
  try{
    const app=path.resolve(process.argv[2]||path.join(work,'AgentLint.html'))
    if(!process.argv[2])assert.equal(spawnSync(process.execPath,['scripts/build-playground.mjs',app]).status,0)
    const json=JSON.stringify({scripts:{build:'private command',test:'private body'}})
    fs.writeFileSync(path.join(work,'package.json'),json)
    for(const lang of ['en','zh']){
      const p=await browser.newPage({offline:true,locale:lang==='en'?'en-US':'zh-CN'})
      p.setDefaultTimeout(9000)
      const errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
      const save=async selector=>{
        const [d]=await Promise.all([p.waitForEvent('download'),p.click(selector)])
        return fs.readFileSync(await d.path(),'utf8')
      }
      const choose=async data=>p.setInputFiles('#packageFile',{name:'package.json',mimeType:'application/json',buffer:Buffer.from(data)})
      await p.goto(pathToFileURL(app).href+'?example=scripts&lang='+lang)
      await p.waitForSelector('.issue.script')
      assert.equal(await p.textContent('#count'),'4')
      await p.click('#base')
      await p.click('#clearPackage')
      assert.match(await p.textContent('#summary'),/unmatched here|本页未匹配/)
      await p.click('#base')
      await p.click('#demoPackage')
      await p.click('#filters [data-kind=script]')
      await p.click('.issue.script')
      assert.match(await p.locator('#agents').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),/npm run verify/)
      await choose(json)
      await p.waitForFunction(()=>!document.getElementById('scriptNames').textContent.includes('lint'))
      assert.doesNotMatch(await p.innerText('body'),/private command|private body/)
      const report=await save('#download')
      assert.doesNotMatch(report,/npm run verify|private command|private body/)
      await choose('{bad')
      await p.waitForSelector('#scriptError:not(:empty)')
      assert.match(await p.textContent('#scriptNames'),/build/)
      for(const width of [1440,900,620,390,320]){
        await p.setViewportSize({width,height:850})
        assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1&&
          ['scriptPanel','filters','resultList'].every(id=>{
            const el=document.getElementById(id)
            return el.scrollWidth<=el.clientWidth+1
          })),true,lang+' '+width)
      }
      await p.fill('#agents','Run `npm run build`.\nRun `pnpm run verify`.')
      await p.fill('#claude','Run `npm run test`.')
      for(const [file,id] of [['AGENTS.md','#agents'],['CLAUDE.md','#claude']]){
        fs.writeFileSync(path.join(work,file),await p.inputValue(id))
      }
      const baseline=path.join(work,lang+'.json')
      const cli=spawnSync(process.execPath,['cli.js',work,'--scripts','--write-baseline',baseline],{encoding:'utf8'})
      assert.equal(cli.status,0,cli.stderr)
      await p.click('#portable')
      assert.equal(await save('#saveBaseline'),fs.readFileSync(baseline,'utf8'))
      await p.setInputFiles('#baselineFile',baseline)
      await p.waitForFunction(()=>document.getElementById('count').textContent==='0')
      await p.click('#base')
      await choose('{"scripts":{"test":"x","verify":"x","build":"x"}}')
      await p.waitForFunction(()=>document.getElementById('count').textContent==='0')
      await p.click('#clearPackage')
      assert.equal(await p.textContent('#scriptNames'),'')
      await p.click('#reset')
      assert.equal(await p.textContent('#count'),'3')
      assert.deepEqual(errors,[])
      await p.close()
    }
    console.log('Passed package checks, invalid imports, redaction, responsive layout and CLI baseline round-trip.')
  }finally{
    await browser.close()
    for(const file of ['package.json','AGENTS.md','CLAUDE.md','zh.json','en.json','AgentLint.html']){
      fs.rmSync(path.join(work,file),{force:true})
    }
    fs.rmdirSync(work)
  }
}
main().catch(e=>{console.error(e.stack.slice(0,640));process.exitCode=1})
