// Keep version 1 identical for the CLI, Pages and single-file editor.
export function parseBaseline(text){
  let data
  try{ data=JSON.parse(text.replace(/^\uFEFF/,'')) }
  catch{ throw Error('Invalid baseline JSON') }
  if(data?.version!==1 || !Array.isArray(data.findings) ||
      data.findings.some(id=>typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id))){
    throw Error('Expected an AgentLint version 1 baseline')
  }
  return data.findings
}

export function encodeBaseline(ids){
  return JSON.stringify({version:1,findings:[...ids].sort()},null,2)+'\n'
}

// Hash repeated keys only once. Preserve multiplicity and input order so
// adding one extra copy is still reported. Bound in-flight browser work.
export function fingerprints(keys,subtle=globalThis.crypto?.subtle,current=()=>true){
  const encoder=new TextEncoder(),unique=[...new Set(keys)],ids=new Map()
  async function digest(key){
    const hash=await subtle.digest('SHA-256',encoder.encode(key))
    ids.set(key,Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''))
  }
  async function all(){
    if(!subtle)throw Error('Web Crypto is unavailable')
    for(let i=0;i<unique.length;i+=64){
      if(!current())return null
      await Promise.all(unique.slice(i,i+64).map(digest))
    }
    return current()?keys.map(key=>ids.get(key)):null
  }
  return all()
}
