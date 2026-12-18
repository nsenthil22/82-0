import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>readFile(path.join(root,name),'utf8');
const pieces=[`const roster = ${await read('rosters.json')};`,`const estimates = ${await read('ratings.json')};`,`const statsSnapshot = ${await read('player-stats.json')};`];
for(const file of ['profiles.js','data.js','playbook.js','engine.js','court.js','voice-previews.js','studio-calls.js','broadcast-moments.js','crowd-assets.js','crowd-audio.js','speech-delivery.js','neural-voice.js','announcer.js','app.js']){
  pieces.push((await read(file))
    .replace(/^import[^\n]*\n/gm,'')
    .replace(/^export\s+/gm,'')
    .replaceAll('href="/"','href=""'));
}
const bundle=pieces.join('\n');
execFileSync(process.execPath,['--input-type=module','--check'],{input:bundle,stdio:['pipe','inherit','inherit']});
const html=(await read('index.html'))
  .replace('<link rel="stylesheet" href="/style.css">',`<style>\n${await read('style.css')}\n</style>`)
  .replace('<script type="module" src="/app.js"></script>','')
  .replace('</body>',`<script type="module">\n${bundle.replaceAll('</script','<\\/script')}\n</script>\n</body>`);
const dist=path.join(root,'dist');
await mkdir(dist,{recursive:true});
await writeFile(path.join(dist,'index.html'),html);
execFileSync('zip',['-j','-q',path.join(root,'82-0.zip'),path.join(dist,'index.html')]);
console.log('Built dist/index.html and 82-0.zip.');
