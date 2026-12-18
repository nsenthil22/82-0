import test from 'node:test';
import assert from 'node:assert/strict';
import {ENTRIES} from '../data.js';
import {simulateGame,snapshotAt} from '../engine.js';
import {Announcer} from '../announcer.js';
import {STUDIO_CALLS} from '../studio-calls.js';

const lineups=[['Stephen Curry','Anthony Edwards','LeBron James','Giannis Antetokounmpo','Rudy Gobert'],['Jalen Brunson','Devin Booker','Kevin Durant','Anthony Davis','Nikola Jokic']].map(t=>t.map(n=>ENTRIES.find(p=>p.name===n)));
const game=simulateGame(lineups,47),names=['Home','Away'];
const byAudio=new Map(Object.values(STUDIO_CALLS).map(c=>[c.audio,c]));
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function timedVoice(){
  const clock={now:0,end:-1,onend:null,played:[]};
  const begin=(duration,done,id,energy)=>{assert.ok(clock.end<=clock.now+.06,'Speakers must not overlap');clock.end=clock.now+duration;clock.onend=done;clock.played.push({at:clock.now,duration,id,energy});};
  const voice={available:true,state:'ready',message:'Ready',stop(){clock.end=-1;clock.onend=null;},clearQueue(){},unlock:async()=>{},init:async()=>{},
    decodePreview:async audio=>({duration:byAudio.get(audio).duration,id:byAudio.get(audio).id}),
    prepare:async(text,speaker,speed)=>({text,speaker,duration:text.split(/\s+/).length/(2.7*speed)}),
    play(clip,done,energy){begin(clip.duration,done,null,energy);},
    playBuffer(buffer,done,energy){begin(buffer.duration,done,buffer.id,energy);},
  };
  return {voice,clock};
}

test('broadcast fills a quarter using real studio durations without overlapping speakers',async t=>{
  const {voice,clock}=timedVoice(),announcer=new Announcer(voice);
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  // Stable phrase choices keep this timing regression reproducible.
  let randomState=82;
  t.mock.method(Math,'random',()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;});
  try{
    await announcer.prepare(game,0,lineups,names);
    let talking=0,gap=0,longestGap=0;
    for(let i=0;i<14400;i++){
      clock.now=i*.05;
      if(clock.onend&&clock.end<=clock.now){const done=clock.onend;clock.onend=null;done();}
      t.mock.timers.tick(50);
      announcer.update({game,elapsed:clock.now,snap:snapshotAt(game,clock.now),lineups,names,playing:true,speed:1});
      await flush();
      if(clock.end>clock.now){talking++;gap=0;}else{gap+=.05;longestGap=Math.max(longestGap,gap);}
    }
    const coverage=talking/14400,expressive=clock.played.filter(c=>c.id).length/clock.played.length;
    t.diagnostic(`Speech ${(coverage*100).toFixed(1)}%; longest gap ${longestGap.toFixed(2)}s; expressive calls ${(expressive*100).toFixed(0)}%.`);
    assert.ok(coverage>.93,`Speech coverage ${coverage}`);
    assert.ok(longestGap<1.5,`Long silent gap ${longestGap}`);
    assert.ok(expressive>.7,'Expressive model should be a regular part of play');
  }finally{announcer.stop();t.mock.timers.reset();}
});

test('an unresolved live voice request cannot block ready emotional commentary',async()=>{
  const {voice,clock}=timedVoice();
  voice.prepare=()=>new Promise(()=>{});
  const announcer=new Announcer(voice);
  try{
    await announcer.warmStudio();clock.now=.2;
    announcer.update({game,elapsed:.2,snap:snapshotAt(game,.2),lineups,names,playing:true,speed:1});
    await flush();
    assert.ok(clock.played.length&&clock.played[0].id,'A bundled line fills the idle booth');
    announcer.update({game,elapsed:.3,snap:snapshotAt(game,.3),lineups,names,playing:false,speed:1});
    assert.equal(clock.onend,null);assert.equal(announcer.callToken,null);
  }finally{announcer.stop();}
});
