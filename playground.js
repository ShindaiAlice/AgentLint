import {analyze,filterKnown,issueKey} from './engine.js'
import {markdown,redact} from './report.js'

const $=id=>document.getElementById(id)
const inputs=new Map([['AGENTS.md',$('agents')],['CLAUDE.md',$('claude')]])
let zh=navigator.language.startsWith('zh'), baseline=null
const t=(en,cn)=>zh?cn:en
const labels=[...document.querySelectorAll('[data-zh]')]
for(const el of labels)el.dataset.en=el.textContent

function scan(){
  return analyze(Array.from(inputs,([file,area])=>({file,text:area.value})))
}

function report(){
  const result=scan()
  return baseline?filterKnown(result,baseline):result
}

function update(){
  const r=report()
  $('base').textContent=baseline?t('Clear baseline','取消基线'):t('Set baseline','设为基线')
  $('heading').textContent=baseline?t('New findings','新增问题'):t('Findings','检查结果')
  $('count').textContent=r.issues.length
  $('aTokens').textContent='~'+r.files[0].tokens+' tokens'
  $('cTokens').textContent='~'+r.files[1].tokens+' tokens'
  $('summary').textContent=baseline?
    t(`${r.baseline.known} known · ${r.baseline.resolved} resolved`,`已有 ${r.baseline.known} 项 · 已解决 ${r.baseline.resolved} 项`):
    t(`~${r.tokens} tokens · ~${r.potentialSavings.tokens} repeated`,`约 ${r.tokens} tokens · 重复约 ${r.potentialSavings.tokens} tokens`)
  const nodes=document.createDocumentFragment()
  const names={duplicate:t('Duplicate','重复'),conflict:t('Possible conflict','可能冲突'),length:t('Over budget','超过预算')}
  for(const issue of r.issues.slice(0,100)){
    const btn=document.createElement('button')
    btn.className='issue '+issue.kind
    const label=document.createElement('strong'),msg=document.createElement('span'),where=document.createElement('small')
    label.textContent=names[issue.kind]
    msg.textContent=issue.message
    const loc=x=>x.file+':'+x.line
    where.textContent=loc(issue)+(issue.related?'   ↔   '+loc(issue.related):'')
    btn.append(label,msg,where)
    btn.onclick=()=>{
      const area=inputs.get(issue.file), rows=area.value.split('\n')
      const start=rows.slice(0,issue.line-1).reduce((n,line)=>n+line.length+1,0)
      area.focus()
      area.setSelectionRange(start,start+rows[issue.line-1].length)
    }
    nodes.append(btn)
  }
  if(!r.issues.length)nodes.append(t('No findings to review.','当前没有待检查的问题。'))
  if(r.issues.length>100)nodes.append(t('Showing the first 100 findings.','仅展示前 100 项。'))
  $('resultList').replaceChildren(nodes)
}
function translate(){
  $('lang').textContent=t('中文','English')
  document.documentElement.lang=t('en','zh-CN')
  for(const el of labels)el.textContent=t(el.dataset.en,el.dataset.zh)
  update()
}
for(const el of inputs.values())el.oninput=update
$('download').onclick=()=>{
  const r=report()
  const text=markdown($('redact').checked?redact(r):r,zh)
  const a=document.createElement('a')
  a.download='agentlint.md'
  a.href=URL.createObjectURL(new Blob([text+'\n'],{type:'text/markdown;charset=utf-8'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('base').onclick=()=>{baseline=baseline?null:scan().issues.map(issueKey);update()}
$('reset').onclick=()=>{
  for(const el of inputs.values())el.value=el.defaultValue
  $('redact').checked=true
  baseline=null
  update()
}
$('lang').onclick=()=>{zh=!zh;translate()}
translate()
