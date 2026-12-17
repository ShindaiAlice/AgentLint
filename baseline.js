import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {filterKnown,issueKey} from './engine.js'

function fingerprint(issue){
  return createHash('sha256').update(issueKey(issue)).digest('hex')
}

export function writeBaseline(filename,report){
  const data={version:1,findings:report.issues.map(fingerprint).sort()}
  fs.writeFileSync(filename,JSON.stringify(data,null,2)+'\n',{flag:'wx'})
}

export function compareBaseline(filename,report){
  let data
  try{
    data=JSON.parse(fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,''))
  }catch(e){
    throw Error(e instanceof SyntaxError?'Invalid baseline JSON':e.message)
  }
  if(data?.version!==1 || !Array.isArray(data.findings) ||
    data.findings.some(id=>typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id))){
    throw Error('Expected an AgentLint version 1 baseline')
  }
  return filterKnown(report,data.findings,fingerprint)
}
