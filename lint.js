import fs from 'node:fs'
import path from 'node:path'
import {analyze} from './engine.js'

const skip = new Set(['.git','node_modules','dist','build','coverage','vendor','.next','.venv','.cache'])
function* discover(dir) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const p=path.join(dir,entry.name)
    if(entry.isDirectory() && !skip.has(entry.name)) yield* discover(p)
    if(!entry.isFile())continue
    const file=p.split(path.sep).join('/')
    if(['AGENTS.md','AGENTS.override.md','CLAUDE.md','.cursorrules'].includes(entry.name) ||
      file.endsWith('/.github/copilot-instructions.md') ||
      (file.includes('/.github/instructions/') && entry.name.endsWith('.instructions.md')) ||
      (file.includes('/.cursor/rules/') && entry.name.endsWith('.mdc'))) yield p
  }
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
  function* sources(){
    for(const filename of [...discover(root)].sort()){
      const file=path.relative(root,filename).split(path.sep).join('/')
      const text=fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'')
      yield {file,text}
    }
  }
  return analyze(sources(),maxTokens,(file,ref)=>missing(root,path.dirname(path.join(root,file)),ref))
}
