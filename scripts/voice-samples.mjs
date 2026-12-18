import {KokoroTTS} from 'kokoro-js';
import {env} from '@huggingface/transformers';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BROADCAST_DEMO,speechDelivery} from '../speech-delivery.js';
import {ANNOUNCER_STYLES} from '../announcer.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
env.cacheDir=path.join(root,'.voice-cache');env.allowLocalModels=false;
console.log('Loading Kokoro neural speech model…');
const tts=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'cpu'});
const previews={};
await mkdir(path.join(root,'voice-samples'),{recursive:true});
for(const style of ANNOUNCER_STYLES){
  const start=performance.now();previews[style.voice]=[];
  for(const [i,segment] of BROADCAST_DEMO.entries()){
    const audio=await tts.generate(segment.text,{voice:style.voice,speed:style.rate*speechDelivery(segment.energy).pace});
    const file=path.join(root,'voice-samples',`${style.voice}-${i}.wav`);await audio.save(file);
    previews[style.voice].push({...segment,audio:(await readFile(file)).toString('base64')});
  }
  console.log(`${style.voice}: four delivery levels, ${((performance.now()-start)/1000).toFixed(1)}s generation`);
}
await writeFile(path.join(root,'voice-previews.js'),`// Generated with Kokoro-82M, Apache-2.0. Original AI voices.\nexport const VOICE_PREVIEWS=${JSON.stringify(previews)};\n`);
console.log('Saved three distinct neural previews.');
