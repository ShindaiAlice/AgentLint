// Assemble the browser-only modules into one file that also works over file://.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {Script} from 'node:vm'

const path=process.argv[2]
if(!path)throw Error('Usage: npm run build:playground -- path/to/AgentLint.html')
const read=name=>readFileSync(new URL('../'+name,import.meta.url))
const text=name=>read(name).toString('utf8').replaceAll('\r\n','\n')
const uri=(name,type)=>'data:image/'+type+';base64,'+read(name).toString('base64')
const hash=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'"

const css=text('playground.css')
const js=["'use strict'",...['engine.js','report.js','portable.js','playground.js'].map(name=>text(name)
  .replace(/^import \{[^}]+\} from '\.\/(?:engine|report|portable)\.js'\s*$/gm,'')
  .replace(/^export (?=function |const )/gm,''))].join('\n')
new Script(js) // Fail the build on conflicting bindings or unbundled imports.
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsafe inline closing tag')

const html=text('index.html')
  .replace('</body>',()=>`<!--\n${text('LICENSE')}\n${text('docs/ARTWORK.md')}\n-->\n</body>`)
  .replace("style-src 'self'; script-src 'self'; img-src 'self' data:",
    'style-src '+hash(css)+'; script-src '+hash(js)+'; img-src data:')
  .replace('<link rel="stylesheet" href="playground.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="playground.js"></script>',()=>'<script type="module">'+js+'</script>')
  .replaceAll('assets/emblem.svg',uri('assets/emblem.svg','svg+xml'))
  .replace(/src="assets\/moonlight-1920\.webp" srcset="[^"]*" sizes="[^"]*"/,
    'src="'+uri('assets/moonlight-1920.webp','webp')+'"')

if(/(?:src|srcset)="(?!data:)|href="assets\/|rel="stylesheet"/.test(html)
    ||!html.includes('style-src '+hash(css))||!html.includes('<script type="module">'+js)){
  throw Error('Check asset paths and Content Security Policy before distributing the playground')
}
writeFileSync(path,html)
