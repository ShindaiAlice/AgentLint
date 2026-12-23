import fs from 'node:fs'
import path from 'node:path'
import {analyze,parsePackageScripts} from './engine.js'

const skip = new Set(['.git','node_modules','dist','build','coverage','vendor','.next','.venv','.cache'])
// A target narrows the directory chain without interpreting tool-specific globs.
function targetChain(root,target){
  if(!target||path.isAbsolute(target))throw Error('--target expects a relative file or directory')
  const relative=path.relative(root,path.resolve(root,target))
  if(path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep))
    throw Error('--target must be inside the scan root')
  const chain=new Set([root])
  let dir=root
  for(const part of relative.split(path.sep).filter(Boolean)){
    dir=path.join(dir,part)
    const entry=fs.lstatSync(dir)
    if(entry.isSymbolicLink())
      throw Error('--target cannot cross a symlink or excluded directory')
    if(entry.isDirectory()){
      dir=fs.realpathSync(dir)
      if(skip.has(path.basename(dir)))throw Error('--target cannot cross a symlink or excluded directory')
      chain.add(dir)
    }
    else if(!entry.isFile())throw Error('--target expects a file or directory')
  }
  return chain
}

function* discover(dir,chain,metadata=false) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const p=path.join(dir,entry.name)
    if(entry.isDirectory() && !skip.has(entry.name)){
      const extra=chain && !chain.has(p)
      if(!extra||metadata||entry.name==='.cursor'||entry.name==='.github')
        yield* discover(p,chain,extra)
    }
    if(!entry.isFile())continue
    if(!metadata&&['AGENTS.md','AGENTS.override.md','CLAUDE.md','.cursorrules'].includes(entry.name)){
      yield p
      continue
    }
    const file=p.split(path.sep).join('/')
    const prefix=file.endsWith('/.github/copilot-instructions.md')?'/.github/':
      entry.name.endsWith('.instructions.md')?'/.github/instructions/':
      entry.name.endsWith('.mdc')?'/.cursor/rules/':null
    if(!prefix)continue
    const index=file.lastIndexOf(prefix)
    if(index>=0&&(!chain||chain.has(path.resolve(file.slice(0,index+1)))))yield p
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

function scriptResolver(root){
  const cache=new Map()
  function lookup(dir){
    if(cache.has(dir))return cache.get(dir)
    const manifest=path.join(dir,'package.json')
    const stat=fs.lstatSync(manifest,{throwIfNoEntry:false})
    let pkg=null
    if(!stat){
      if(dir!==root)pkg=lookup(path.dirname(dir))
    }else if(stat.isFile()){
      const relative=path.relative(root,manifest).split(path.sep).join('/')
      pkg=parsePackageScripts(fs.readFileSync(manifest,'utf8'),relative)
    }
    // A symlink or non-file stops the lookup. Never silently fall back to
    // another package if this package's manifest could not be verified.
    cache.set(dir,pkg)
    return pkg
  }
  return file=>lookup(path.dirname(path.join(root,file)))
}

export function lint(directory='.',maxTokens=2000,target,checkScripts=false){
  const root=fs.realpathSync(directory)
  const chain=target===undefined?null:targetChain(root,target)
  function* sources(){
    for(const filename of [...discover(root,chain)].sort()){
      const file=path.relative(root,filename).split(path.sep).join('/')
      const text=fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'')
      yield {file,text}
    }
  }
  return analyze(sources(),maxTokens,(file,ref)=>missing(root,path.dirname(path.join(root,file)),ref),
    checkScripts?scriptResolver(root):undefined)
}
