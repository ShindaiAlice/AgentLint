import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {filterKnown,issueKey} from './engine.js'
import {encodeBaseline,parseBaseline} from './portable.js'

function fingerprint(issue){
  return createHash('sha256').update(issueKey(issue)).digest('hex')
}

export function writeBaseline(filename,report){
  const text=encodeBaseline(report.issues.map(fingerprint))
  fs.writeFileSync(filename,text,{flag:'wx'})
}

export function compareBaseline(filename,report){
  const ids=parseBaseline(fs.readFileSync(filename,'utf8'))
  return filterKnown(report,ids,fingerprint)
}
