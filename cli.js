#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {lint} from './lint.js'
import {compareBaseline,writeBaseline} from './baseline.js'

const options={
  help:{type:'boolean',short:'h'},strict:{type:'boolean'},json:{type:'boolean'},
  github:{type:'boolean'},'max-tokens':{type:'string',default:'2000'},
  baseline:{type:'string'},'write-baseline':{type:'string'}
}
const usage='agentlint [directory] [--max-tokens 2000] [--strict] [--json | --github] [--baseline FILE | --write-baseline FILE]'
const clean=s=>s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ')
const escape=s=>clean(s).replaceAll('%','%25').replaceAll(':','%3A').replaceAll(',','%2C')
const location=x=>clean(x.file)+':'+x.line
const labels={duplicate:'Duplicate rules',conflict:'Possible conflicts',missing:'Missing references',length:'Over budget'}
function main(){
  const {values:v,positionals:p}=parseArgs({options,allowPositionals:true})
  if(v.help){
    console.log(usage+'\n--strict exits 1 on findings. --github emits Actions annotations.'+
      '\n--write-baseline creates a new fingerprint file. --baseline reports new findings only.')
    return
  }
  const limit=Number(v['max-tokens'])
  if(p.length>1||!Number.isSafeInteger(limit)||limit<1||v.json&&v.github)throw Error(usage)
  const save=v['write-baseline']
  if(save===''||v.baseline===''||(save&&v.baseline))throw Error(usage)
  const scan=lint(p[0],limit)
  if(save)writeBaseline(save,scan)
  const r=v.baseline?compareBaseline(v.baseline,scan):scan
  if(v.json)console.log(JSON.stringify(r,null,2))
  else{
    console.log('AgentLint  /  '+r.files.length+' instruction files')
    if(save)console.log('Created baseline '+clean(save))
    if(r.baseline)console.log('Baseline  /  '+r.baseline.new+' new · '+r.baseline.known+' known · '+r.baseline.resolved+' resolved')
    for(const f of r.files)console.log('  '+clean(f.file)+'  ~'+f.tokens+' tokens')
    console.log('')
    for(const [k,n] of Object.entries(r.counts))console.log(labels[k].padEnd(24)+n)
    console.log('Estimated context       '+r.tokens+' tokens')
    console.log('Potential savings       '+r.potentialSavings.percent+'% (~'+r.potentialSavings.tokens+' tokens)')
    if(!r.files.length)console.log('No supported instruction files found.')
    if(r.issues.length)console.log('\nReview scope before merging or deleting rules.')
    for(const i of r.issues){
      const msg=clean(i.message).slice(0,220)+(i.related?' [see '+location(i.related)+']':'')
      console.log(v.github?'::warning file='+escape(i.file)+',line='+i.line+',title=AgentLint '+i.kind+'::'+msg.replaceAll('%','%25'):
        '['+i.kind+'] '+location(i)+'  '+msg)
    }
  }
  if(v.strict&&r.issues.length)process.exitCode=1
}
try{main()}catch(error){console.error('agentlint: '+clean(error.message));process.exitCode=2}
