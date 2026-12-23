export const clean=s=>s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ')
export const location=x=>clean(x.file)+':'+x.line

export function redact(report){
  return {...report,issues:report.issues.map(i=>({...i,message:'[redacted]'}))}
}

function code(value){
  const text=clean(value)
  const fence='`'.repeat(1+Math.max(0,...(text.match(/`+/g)||[]).map(s=>s.length)))
  return fence+' '+text+' '+fence
}

export function markdown(r,zh=false,partial=false){
  const labels={conflict:'可能冲突',duplicate:'重复',length:'超过预算',missing:'缺失引用',script:'未声明的脚本'}
  const lines=['## AgentLint','',zh?
    `${r.files.length} 份文件 · 约 ${r.tokens} tokens · ${r.issues.length} 个问题`:
    `${r.files.length} files · ~${r.tokens} tokens · ${r.issues.length} findings`]
  if(r.scripts)lines.push('',zh?
    '已核对 '+r.scripts.checked+' 条脚本命令，'+r.scripts.unverified+' 条缺少本地清单。':
    'Script references · '+r.scripts.checked+' checked · '+r.scripts.unverified+' without a local manifest')
  const b=r.baseline
  if(b)lines.push('',zh?`新增 ${b.new} 项 · 已有 ${b.known} 项 · ${partial?'本页未匹配':'已解决'} ${b.resolved} 项`:
    `${b.new} new · ${b.known} known · ${b.resolved} ${partial?'unmatched in this view':'resolved'}`)
  lines.push('')
  for(const issue of r.issues){
    const other=issue.related?' ↔ '+code(location(issue.related)):''
    const label=zh?labels[issue.kind]:issue.kind
    lines.push('- **'+label+'** '+code(location(issue))+other+' — '+code(issue.message.slice(0,220)))
  }
  if(!r.issues.length)lines.push(r.files.length?
    (zh?'当前没有待检查的问题。':'No findings to review.'):
    (zh?'没有找到支持的规则文件。':'No supported instruction files found.'))
  return lines.join('\n')
}
