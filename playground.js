import {analyze,filterKnown,issueKey,parsePackageScripts} from './engine.js'
import {markdown,redact} from './report.js'
import {parseBaseline,encodeBaseline,fingerprints} from './portable.js'

const $=id=>document.getElementById(id)
const inputs=new Map([['AGENTS.md',$('agents')],['CLAUDE.md',$('claude')]])
let budget=2000, imported=false, revision=0, transferId=0
let manifest=null,manifestId=0,examplePackage=false,baselineWithScripts=false
const partialView=()=>imported||(baselineWithScripts&&!manifest)
const language=new URLSearchParams(window.location.search).get('lang')
let zh=language==='zh'||(language!=='en'&&navigator.language.startsWith('zh')), baseline=null, filter='all', report
const t=(en,cn)=>zh?cn:en
const labels=[...document.querySelectorAll('[data-zh]')]
for(const el of labels)el.dataset.en=el.textContent

function scan(){
  return analyze(Array.from(inputs,([file,area])=>({file,text:area.value})),budget,undefined,
    manifest?()=>manifest:undefined)
}

function scriptStatus(result){
  $('scriptPanel').classList.toggle('active',!!manifest)
  $('clearPackage').hidden=!manifest
  const n=result.scripts?.checked
  $('scriptState').textContent=manifest?
    (examplePackage?t('Example · ','示例 · '):'')+t(n+' checked','已核对 '+n+' 条'):
    t('Optional','可选')
  const names=manifest?[...manifest.names]:[]
  $('scriptNames').textContent=!manifest?'':names.length?
    t('Declared · ','已声明 · ')+names.slice(0,30).join(' · ')+(names.length>30?' …':''):
    t('No scripts declared.','未声明任何脚本。')
}

function setPackage(pkg,example=false){
  manifestId++
  manifest=pkg
  examplePackage=example
  $('scriptError').textContent=''
  filter='all'
  update()
}
$('loadPackage').onclick=()=>$('packageFile').click()
$('packageFile').onchange=async e=>{
  const file=e.target.files[0],id=++manifestId
  e.target.value=''
  if(!file)return
  try{
    if(file.size>1024*1024)throw Error('size')
    const json=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    if(id===manifestId)setPackage(parsePackageScripts(json))
  }catch{
    if(id===manifestId)$('scriptError').textContent=t(
      'Choose a valid UTF-8 package.json up to 1 MiB. No changes made.',
      '请使用不超过 1 MiB 的 UTF-8 package.json。已保留当前设置。')
  }
}
$('demoPackage').onclick=()=>setPackage({file:'package.json',names:new Set(['build','lint','test'])},true)
$('clearPackage').onclick=()=>setPackage(null)

function showBudget(id,tokens){
  const meter=$(id+'Budget'),label=$(id+'Tokens')
  meter.max=budget
  meter.value=tokens
  meter.parentElement.classList.toggle('over',tokens>budget)
  label.textContent='~'+tokens+' / '+budget+' tokens'
  meter.parentElement.title=t('Estimated tokens / file budget','估算 token 用量 / 每份文件的预算')
}

async function update(){
  const id=++revision
  const result=scan()
  if(imported){
    $('download').disabled=true
    $('results').setAttribute('aria-busy','true')
    try{
      const list=await fingerprints(result.issues.map(issueKey),globalThis.crypto?.subtle,()=>id===revision)
      if(!list||id!==revision)return
      const keys=new Map(result.issues.map((issue,i)=>[issue,list[i]]))
      report=filterKnown(result,baseline,issue=>keys.get(issue))
    }catch{
      if(id!==revision)return
      imported=false
      baseline=null
      report=result
      $('file-error').textContent=t('Could not compare. Showing all findings.','无法对比，已显示全部结果。')
    }
  }else report=baseline?filterKnown(result,baseline):result
  $('download').disabled=false
  $('results').removeAttribute('aria-busy')
  const r=report
  scriptStatus(r)
  $('base').querySelector('span').textContent=baseline?t('Clear baseline','取消基线'):t('Set baseline','设为基线')
  $('base').setAttribute('aria-pressed',String(!!baseline))
  $('heading').textContent=baseline?t('New findings','新增问题'):t('Findings','检查结果')
  $('count').textContent=r.issues.length
  showBudget('a',r.files[0].tokens)
  showBudget('c',r.files[1].tokens)
  $('summary').textContent=baseline?
    t(`${r.baseline.known} known · ${r.baseline.resolved} ${partialView()?'unmatched here':'resolved'}`,
      `已有 ${r.baseline.known} 项 · ${partialView()?'本页未匹配':'已解决'} ${r.baseline.resolved} 项`):
    t(`~${r.tokens} tokens · ~${r.potentialSavings.tokens} repeated`,`约 ${r.tokens} tokens · 重复约 ${r.potentialSavings.tokens} tokens`)
  if(!r.counts[filter])filter='all'
  const tabs={all:t('All','全部'),conflict:t('Conflicts','冲突'),duplicate:t('Duplicates','重复'),script:t('Scripts','脚本'),length:t('Budget','超出预算')}
  const buttons=[]
  for(const [kind,title] of Object.entries(tabs)){
    const count=kind==='all'?r.issues.length:r.counts[kind]
    if(!count)continue
    const btn=document.createElement('button'),n=document.createElement('small')
    btn.dataset.kind=kind
    n.textContent=count
    btn.append(title,n)
    btn.onclick=()=>{filter=kind;showIssues()}
    buttons.push(btn)
  }
  $('filters').replaceChildren(...buttons)
  showIssues()
}

function clearTarget(){
  for(const marker of document.querySelectorAll('.gutter mark'))marker.replaceWith(marker.textContent)
  for(const link of document.querySelectorAll('.locations [aria-current]'))link.removeAttribute('aria-current')
}

function jumpTo({file,line},link){
  clearTarget()
  const area=inputs.get(file), rows=area.value.split('\n')
  const start=rows.slice(0,line-1).reduce((n,row)=>n+row.length+1,0)
  const gutter=$(area.id+'-numbers'),numbers=gutter.textContent
  // Keep the gutter as plain text even for large files, except for this one marker.
  const position=('\n'+numbers+'\n').indexOf('\n'+line+'\n')
  const mark=document.createElement('mark')
  mark.textContent=line
  gutter.replaceChildren(numbers.slice(0,position),mark,numbers.slice(position+String(line).length))
  link.setAttribute('aria-current','location')
  area.focus({preventScroll:true})
  area.setSelectionRange(start,start+rows[line-1].length)
  area.scrollTop=(line-1)*parseFloat(getComputedStyle(area).lineHeight)-area.clientHeight/2
  gutter.scrollTop=area.scrollTop
  area.scrollLeft=0
  area.scrollIntoView({block:'nearest'})
}

function issueIcon(kind){
  const paths={
    conflict:'M12 3 2 20h20L12 3Zm0 6v5m0 3v.2',
    duplicate:'M8 8h12v12H8zM4 15H3V3h12v1',
    script:'m5 5 7 7-7 7m8-1h7',
    length:'M5 6h14M5 12h14M5 18h7m6-2v4m-2-2h4',
    done:'m4 12 5 5L20 6'
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('class','icon')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[kind])
  svg.append(path)
  return svg
}

function showIssues(){
  clearTarget()
  for(const btn of $('filters').children)btn.setAttribute('aria-pressed',String(btn.dataset.kind===filter))
  const visible=filter==='all'?report.issues:report.issues.filter(i=>i.kind===filter)
  const nodes=document.createDocumentFragment()
  const names={duplicate:t('Duplicate','重复'),conflict:t('Possible conflict','可能冲突'),script:t('Undeclared script','未声明的脚本'),length:t('Over budget','超过预算')}
  for(const issue of visible.slice(0,100)){
    const item=document.createElement('div'),locations=document.createElement('div')
    item.className='finding'
    locations.className='locations'
    // The engine formats conflicts in original → current order.
    for(const target of [issue.related,issue].filter(Boolean)){
      const link=document.createElement('button')
      link.className=inputs.get(target.file).id
      link.textContent=target.file+':'+target.line
      link.title=t('Go to ','定位到 ')+link.textContent
      link.onclick=()=>jumpTo(target,link)
      locations.append(link)
    }
    const btn=document.createElement('button')
    btn.className='issue '+issue.kind
    const label=document.createElement('strong'),msg=document.createElement('span')
    label.textContent=names[issue.kind]
    msg.textContent=issue.message
    btn.append(issueIcon(issue.kind),label,msg)
    btn.onclick=()=>jumpTo(issue,locations.lastElementChild)
    item.append(btn,locations)
    nodes.append(item)
  }
  if(!visible.length){
    const empty=document.createElement('p')
    empty.className='empty'
    empty.append(issueIcon('done'),t('No findings to review.','当前没有待检查的问题。'))
    nodes.append(empty)
  }
  if(visible.length>100)nodes.append(t('Showing the first 100. Markdown includes all findings.','当前展示前 100 项，Markdown 包含全部问题。'))
  $('resultList').replaceChildren(nodes)
  $('resultList').scrollTop=0
}

function translate(){
  $('lang').querySelector('span').textContent=t('中文','English')
  document.documentElement.lang=t('en','zh-CN')
  document.title=t('AgentLint · Rule playground','AgentLint · 规则检查')
  document.querySelector('.heading a').href='https://github.com/ShindaiAlice/AgentLint'+t('#try-it','/blob/main/README.zh-CN.md#快速试用')
  for(const el of labels)el.textContent=t(el.dataset.en,el.dataset.zh)
  for(const [name,area] of inputs){
    const btn=document.querySelector('[data-area="'+area.id+'"]')
    btn.title=t('Open a file in ','导入文件到 ')+name
    btn.setAttribute('aria-label',btn.title)
  }
  $('focus').title=t('Focus mode','专注模式')
  $('focus').setAttribute('aria-label',$('focus').title)
  $('file-error').textContent=''
  $('download').title=t('Save all findings, regardless of the active filter','导出当前基线下的全部问题，不受筛选条件影响')
  update()
}

function lineNumbers(area){
  const gutter=$(area.id+'-numbers')
  const count=area.value.split('\n').length
  if(Number(gutter.dataset.size)!==count){
    gutter.dataset.size=count
    gutter.parentElement.classList.toggle('wide',count>=1000)
    gutter.textContent=Array.from({length:count},(_,i)=>i+1).join('\n')
  }
  gutter.scrollTop=area.scrollTop
}

for(const area of inputs.values()){
  lineNumbers(area)
  area.oninput=()=>{lineNumbers(area);update()}
  area.onscroll=()=>{$(area.id+'-numbers').scrollTop=area.scrollTop}
}

for(const btn of document.querySelectorAll('.load')){
  btn.onclick=()=>{
    $('file').dataset.area=btn.dataset.area
    $('file').click()
  }
}
$('file').onchange=async e=>{
  const file=e.target.files[0],area=$(e.target.dataset.area)
  e.target.value=''
  if(!file)return
  $('file-error').textContent=''
  const before=area.value
  try{
    if(file.size>1024*1024)throw Error()
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    if(text.includes('\0'))throw Error()
    if(area.value!==before)return
    area.value=text
    area.scrollTop=area.scrollLeft=0
    lineNumbers(area)
    filter='all'
    update()
  }catch{
    $('file-error').textContent=t('Choose a UTF-8 text file up to 1 MiB.','请选择不超过 1 MiB 的 UTF-8 文本文件。')
  }
}
function saveFile(name,text,type){
  const a=document.createElement('a')
  a.download=name
  a.href=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('download').onclick=()=>{
  const text=markdown($('redact').checked?redact(report):report,zh,partialView())
  saveFile('agentlint.md',text+'\n','text/markdown')
}

function transferStatus(text=''){
  $('transferMessage').textContent=text
  const n=baseline?baseline.length:scan().issues.length
  $('snapshotTitle').textContent=(baseline?t('Active baseline','当前基线'):t('Current scan','本次检查'))+' · '+n+t(n===1?' finding':' findings',' 项')
  $('snapshotText').textContent=baseline?
    t('Save the original snapshot. Clear it first to capture your latest edits. Loading another file replaces it.',
      '下载时保留原基线，不会收入新增问题。要更新基线请先取消。载入其他文件将替换当前基线。'):
    t('Save all current findings or load a version 1 JSON file from AgentLint to see what changed.',
      '下载本次检查的全部问题指纹，或载入 AgentLint 的版本 1 基线，只查看新增问题。')
}
function transferBusy(value){
  for(const id of ['openBaseline','saveBaseline','applyLimit','limit'])$(id).disabled=value
}
$('portable').onclick=()=>{
  transferId++
  $('limit').value=budget
  transferBusy(false)
  transferStatus()
  $('transfer').showModal()
}
$('closeTransfer').onclick=()=>$('transfer').close()
function applyBudget(){
  if(!$('limit').reportValidity())return false
  const next=$('limit').valueAsNumber
  if(!Number.isSafeInteger(next)||next<1)return false
  if(next!==budget){budget=next;update()}
  return true
}
$('limits').onsubmit=e=>{
  e.preventDefault()
  if(applyBudget()) transferStatus(t('Applied to both files.','已应用到两份文件。'))
}
function available(){
  if(globalThis.crypto?.subtle)return true
  transferStatus(t('Open the HTTPS site or offline HTML in a modern browser.','请用新版浏览器打开 HTTPS 网页或单文件离线版。'))
  return false
}
$('saveBaseline').onclick=async()=>{
  if(!available()||!applyBudget())return
  const id=++transferId
  const active=()=>id===transferId&&$('transfer').open
  transferBusy(true)
  try{
    const ids=imported?baseline:await fingerprints(baseline||scan().issues.map(issueKey),crypto.subtle,active)
    if(!active()||!ids)return
    saveFile('agentlint-baseline.json',encodeBaseline(ids),'application/json')
    transferStatus(t('Download requested. Use --baseline with this file.','已请求下载。在命令行用 --baseline 指定此文件。'))
  }catch{
    if(active())transferStatus(t('Could not save the baseline.','无法保存基线。'))
  }finally{if(active())transferBusy(false)}
}
$('openBaseline').onclick=()=>{
  if(available()&&$('limit').reportValidity())$('baselineFile').click()
}
$('baselineFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||!available())return
  if(file.size>8*1024*1024){
    transferStatus(t('Choose a JSON file up to 8 MiB.','请选择不超过 8 MiB 的 JSON 文件。'))
    return
  }
  const id=++transferId
  transferBusy(true)
  try{
    const keys=parseBaseline(await file.text())
    if(id!==transferId||!$('transfer').open)return
    transferBusy(false)
    if(!applyBudget())return
    baseline=keys
    imported=true
    filter='all'
    $('file-error').textContent=''
    $('transfer').close()
    update()
  }catch{
    if(id===transferId)transferStatus(t('Invalid AgentLint baseline. The previous baseline is unchanged.',
      '基线格式无效。原有基线已保留。'))
  }finally{if(id===transferId)transferBusy(false)}
}
$('focus').onclick=()=>{
  const on=document.body.classList.toggle('focus')
  $('focus').setAttribute('aria-pressed',String(on))
}
$('base').onclick=()=>{
  baseline=baseline?null:scan().issues.map(issueKey)
  baselineWithScripts=!!(baseline&&manifest)
  imported=false
  filter='all'
  update()
}
$('reset').onclick=()=>{
  for(const el of inputs.values()){
    el.value=el.defaultValue
    el.scrollTop=el.scrollLeft=0
    lineNumbers(el)
  }
  $('file-error').textContent=''
  $('redact').checked=true
  filter='all'
  baseline=null
  imported=false
  baselineWithScripts=false
  budget=2000
  $('scriptPanel').open=false
  setPackage(null)
}
$('lang').onclick=()=>{zh=!zh;translate()}
if(new URLSearchParams(window.location.search).get('example')==='scripts'){
  $('scriptPanel').open=true
  $('demoPackage').click()
}
translate()
