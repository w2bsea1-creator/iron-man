import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
// With outDir, each GLB is written as a hashed static file and the define
// value becomes 'url:/assets/<key>.<hash>.glb', fetched lazily at boot.
// Without it, the legacy single-file mode embeds gzipped base64.
export function embed19(keys=['titan','astoria','street','tower','wardrobe','district20','architecture21','vehicles21','people21','rig23'],compressed=false,outDir=null) {
  const output={}
  for (const key of keys) {
    const url=new URL('../models/glb/'+key+'.glb',import.meta.url)
    if(existsSync(url)){
      const bytes=readFileSync(url)
      if(outDir){
        mkdirSync(new URL('../'+outDir,import.meta.url),{recursive:true})
        const name=key+'.'+createHash('sha256').update(bytes).digest('hex').slice(0,10)+'.glb'
        writeFileSync(new URL('../'+outDir+'/'+name,import.meta.url),bytes)
        output[key]='url:/assets/'+name
      }else{
        output[key]=compressed?'gz:'+gzipSync(bytes,{level:9}).toString('base64'):bytes.toString('base64')
      }
    }
  }
  return {__ASSETS19__:JSON.stringify(output)}
}
