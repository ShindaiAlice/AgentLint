import fs from 'node:fs'
import path from 'node:path'

const skip = new Set(['.git','node_modules','dist','build','coverage','vendor','.next','.venv','.cache'])
function* discover(dir) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const p=path.join(dir,entry.name)
    if(entry.isDirectory() && !skip.has(entry.name)) yield* discover(p)
    if(entry.isFile() && (['AGENTS.md','CLAUDE.md','.cursorrules'].includes(entry.name) ||
      (entry.name==='copilot-instructions.md' && path.basename(dir)==='.github'))) yield p
  }
}

function units(s) {
  let n=0
  for(const c of s) n+=c.codePointAt(0)>255?4:1
  return n
}

function* statements(text) {
  let fence='', front=false,comment=false
  const rows=text.split(/\r?\n/)
  for(let i=0;i<rows.length;i++) {
    let s=rows[i].trim()
    if(i===0 && s==='---' && rows.slice(1).some(x=>x.trim()==='---')) {front=true;continue}
    if(front){if(s==='---') front=false;continue}
    if(fence){if(s.startsWith(fence)&&!s.slice(fence.length).replaceAll(fence[0],'').trim())fence='';continue}
    if(comment){if(!s.includes('-->'))continue;comment=false;s=s.slice(s.indexOf('-->')+3)}
    s=s.replace(/<!--.*?-->/g,'')
    if(s.includes('<!--')){comment=true;s=s.split('<!--')[0]}
    const m=s.match(/^(`{3,}|~{3,})/)
    if(m){fence=m[1];continue}
    if(/^(?:#|>|\||---|___|\*\*\*|\[[^\]]+\]:)/.test(s))continue
    s=s.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/,'').trim()
    const rule=s.replace(/\*\*|`/g,'').replace(/[.!。！]+$/,'').replace(/\s+/g,' ').trim()
    if(rule)yield {rule,line:i+1,size:units(rows[i])+(i+1<rows.length?1:0),raw:s}
  }
}

function directive(rule) {
  const s=rule.toLowerCase().replace(/^please |^请/,'').trim()
  if(/(?:\b(?:if|unless|except|when)\b|如果|除非|当|则|[，,;；])/.test(s))return
  const no=/^(?:(?:never|must not|do not|don't|avoid|should not)\s+|禁止|不得|不要|不允许|切勿)/
  const negative=no.test(s)
  const action=s.replace(no,'').replace(/^(?:(?:always|must|should|only)\s+|必须|始终|务必|只允许|只能|仅)/,'').trim()
  if(!/^(?:(?:use|run|write|edit|modify|commit|add|install|delete|enable|disable|push|test|format|change)\s+|使用|运行|执行|修改|提交|编辑|删除|添加|安装|启用|禁用)/.test(action))return
  const tool=action.match(/^(?:use |使用\s*)(npm|pnpm|yarn|bun)(?: as (?:the )?package manager| 作为包管理器)?$/)
  return {action,negative,tool:!negative && tool?.[1]}
}

function references(s) {
  const refs=new Set()
  function add(str,explicit=false) {
    let v=str.trim().replace(/^@/,'').split(/[?#]/)[0]
    if(!v || /^(?:[a-z][\w+.-]*:|\/\/|~|\\)/i.test(v) || /[*{}$<>]/.test(v))return
    try{v=decodeURIComponent(v)}catch{return}
    if(!explicit && (!/^(?:\.{0,2}\/|[\w.-]+\/|\.?[\w-]+\.[a-z0-9]+$|Dockerfile$|Makefile$)/i.test(v) || /[\s=]/.test(v)))return
    refs.add(v.replaceAll('\\','/'))
  }
  const rest=s.replace(/\[[^\]]*\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g,(_,a,b)=>{add(a||b,true);return ' '})
    .replace(/`([^`]+)`/g,(_,a)=>{add(a);return ' '})
  for(const m of rest.matchAll(/(?:^|[\s(：])(@?\.{0,2}\/[\w./-]+|@?[\w.-]+(?:\/[\w.-]+)+\.[a-zA-Z0-9]+|@?[\w.-]+\.(?:mdx?|tsx?|jsx?|json|py|ya?ml|toml|css|html|rs|go|sh|txt)\b|@[\w.-]+\.\w+)/g)){
    add(m[1].replace(/[.,]+$/,''))
  }
  return refs
}
function missing(root,dir,v){
  const bases=v.startsWith('/')?[root]:v.startsWith('.')?[dir]:[dir,root]
  let local=false
  for(const base of bases){
    const dest=path.resolve(base,v.replace(/^\/+/,''))
    const rel=path.relative(root,dest)
    if(path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))continue
    local=true
    if(fs.existsSync(dest))return false
  }
  return local
}

export function lint(directory='.',maxTokens=2000){
  const root=fs.realpathSync(directory)
  const files=[],issues=[],seen=new Map(),directions=new Map()
  let total=0,repeated=0
  for(const filename of [...discover(root)].sort()){
    const file=path.relative(root,filename).split(path.sep).join('/')
    const text=fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'')
    const tokens=Math.ceil(units(text)/4)
    total+=tokens
    files.push({file,tokens})
    if(tokens>maxTokens)issues.push({kind:'length',file,line:1,message:tokens+' > '+maxTokens+' tokens'})
    for(const {line,rule,size,raw} of statements(text)){
      const loc={file,line}
      for(const ref of references(raw))if(missing(root,path.dirname(filename),ref))
        issues.push({kind:'missing',...loc,message:ref})
      if(seen.has(rule)){
        repeated+=size
        issues.push({kind:'duplicate',...loc,related:seen.get(rule),message:rule})
        continue
      }
      seen.set(rule,loc)
      const d=directive(rule)
      if(!d)continue
      const other=directions.get((d.negative?'+':'-')+d.action)
      const prev=other||(d.tool && directions.get('package-manager'))
      if(prev && (other||prev.tool!==d.tool))
        issues.push({kind:'conflict',...loc,related:prev.loc,message:prev.rule+' ↔ '+rule})
      const entry={rule,loc,tool:d.tool}
      directions.set((d.negative?'-':'+')+d.action,entry)
      if(d.tool&&!directions.has('package-manager'))directions.set('package-manager',entry)
    }
  }
  const saved=Math.min(total,Math.round(repeated/4))
  const counts=Object.fromEntries(['duplicate','conflict','missing','length'].map(k=>[k,issues.filter(i=>i.kind===k).length]))
  return {files,counts,tokens:total,potentialSavings:{tokens:saved,percent:total?Math.round(100*saved/total):0},issues}
}
