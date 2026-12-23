function units(s) {
  let n=0
  for(const c of s) n+=c.codePointAt(0)>255?4:1
  return n
}

function* statements(text,includeCommands=false) {
  let fence='', front=false,comment=false,shell=false
  const rows=text.split(/\r?\n/)
  for(let i=0;i<rows.length;i++) {
    let s=rows[i].trim()
    if(i===0 && s==='---' && rows.slice(1).some(x=>x.trim()==='---')) {front=true;continue}
    if(front){if(s==='---') front=false;continue}
    if(fence){
      if(s.startsWith(fence)&&!s.slice(fence.length).replaceAll(fence[0],'').trim())fence=''
      else if(shell)yield {line:i+1,raw:s,commandOnly:true}
      continue
    }
    if(comment){if(!s.includes('-->'))continue;comment=false;s=s.slice(s.indexOf('-->')+3)}
    s=s.replace(/<!--.*?-->/g,'')
    if(s.includes('<!--')){comment=true;s=s.split('<!--')[0]}
    const m=s.match(/^(`{3,}|~{3,})/)
    if(m){
      fence=m[1]
      shell=includeCommands&&/^(?:sh|bash|zsh|shell|shellscript|console|powershell|pwsh|cmd)?$/i.test(s.slice(fence.length).trim())
      continue
    }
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
// Only script names enter a scan. Do not interpret values as commands.
export function parsePackageScripts(text,file='package.json'){
  let pkg
  try{pkg=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('Invalid JSON in '+file)}
  const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
  if(!record(pkg)||('scripts' in pkg&&(!record(pkg.scripts)||Object.values(pkg.scripts).some(v=>typeof v!=='string'))))
    throw Error('Invalid package scripts in '+file)
  return {file,names:new Set(Object.keys(pkg.scripts||{}))}
}

// Accept literal invocations. Workspace flags, optional scripts and directory
// changes have different resolution rules, so leave those to the package manager.
function* scriptCommands(raw,shell){
  if(!raw.includes('npm')||/^(?:never|do not|don't|avoid|must not|禁止|不得|不要|切勿)/i.test(raw))return
  const spans=shell?[]:[...raw.matchAll(/`([^`]+)`/g)].map(m=>m[1])
  const plain=raw.replace(/^(?:(?:please\s+)?(?:run|use|execute)\s+|(?:运行|执行|使用)\s*)/i,'')
  for(const span of spans.length?spans:[shell?raw:plain.replace(/[.!。！]+$/,'')]){
    const str=span.trim().replace(/^\$\s+/,'')
    if(/[`'"\\|;$<>]/.test(str)||/(^|&&)\s*(?:cd|pushd|popd)\b/.test(str))continue
    for(const part of str.split('&&')){
      const m=part.trim().match(/^(npm|pnpm)\s+(run|run-script)\s+([\w][\w:.-]*)(?=\s|$)(.*)$/)
      if(!m)continue
      const [,tool,action,name,rest]=m
      if((tool==='npm'&&['env','start','stop','restart'].includes(name))||
          /(?:^|\s)(?:--(?:if-present|workspaces?|prefix|filter|recursive|dir|workspace-root)(?:[=\s]|$)|-[wrCF])/.test(rest.split(/\s--(?:\s|$)/)[0]))continue
      yield {name,command:[tool,action,name].join(' ')}
    }
  }
}

// The CLI resolves paths and packages. The browser can supply one manifest.
export function analyze(sources,maxTokens=2000,missingPath,resolveScripts){
  const files=[],issues=[],seen=new Map(),directions=new Map()
  const scripts={checked:0,unverified:0}
  let total=0,repeated=0
  for(const {file,text} of sources){
    const tokens=Math.ceil(units(text)/4)
    total+=tokens
    files.push({file,tokens})
    if(tokens>maxTokens)issues.push({kind:'length',file,line:1,message:tokens+' > '+maxTokens+' tokens'})
    let pkg
    for(const {line,rule,size,raw,commandOnly} of statements(text,!!resolveScripts)){
      const loc={file,line}
      if(resolveScripts)for(const {name,command} of scriptCommands(raw,commandOnly)){
        if(pkg===undefined)pkg=resolveScripts(file)||null
        if(!pkg){scripts.unverified++;continue}
        scripts.checked++
        if(!pkg.names.has(name))issues.push({kind:'script',...loc,message:command+' → '+pkg.file})
      }
      if(commandOnly)continue
      if(missingPath)for(const ref of references(raw))if(missingPath(file,ref))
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
  const result={files,counts,tokens:total,potentialSavings:{tokens:saved,percent:total?Math.round(100*saved/total):0},issues}
  if(resolveScripts){
    counts.script=issues.filter(i=>i.kind==='script').length
    result.scripts=scripts
  }
  return result
}

// Moving a rule by a few lines should not reset review history. Multiplicity
// matters: a third copy of an existing duplicate must still be reported.
export function issueKey({kind,file,message,related}){
  return JSON.stringify([kind,file,message,related?.file])
}

export function filterKnown(report,keys,key=issueKey){
  const remaining=new Map()
  for(const id of keys)remaining.set(id,(remaining.get(id)||0)+1)
  const issues=report.issues.filter(issue=>{
    const id=key(issue)
    if(!remaining.get(id))return true
    remaining.set(id,remaining.get(id)-1)
    return false
  })
  const known=report.issues.length-issues.length
  const counts=Object.fromEntries(Object.keys(report.counts).map(kind=>[kind,0]))
  for(const i of issues)counts[i.kind]++
  return {...report,issues,counts,baseline:{known,new:issues.length,resolved:keys.length-known}}
}
