import test from 'node:test';
import assert from 'node:assert/strict';
import {ENTRIES} from '../data.js';
import {simulateGame,snapshotAt} from '../engine.js';
import {Court} from '../court.js';
import {Announcer,ANNOUNCER_STYLES} from '../announcer.js';
import {VOICE_PREVIEWS} from '../voice-previews.js';
import {NeuralVoice} from '../neural-voice.js';
const lineups=[['Stephen Curry','Anthony Edwards','LeBron James','Giannis Antetokounmpo','Rudy Gobert'],['Jalen Brunson','Devin Booker','Kevin Durant','Anthony Davis','Nikola Jokic']].map(t=>t.map(n=>ENTRIES.find(p=>p.name===n)));
const game=simulateGame(lineups,47);

test('players stay on court, threes release beyond the line, and possessions join continuously',()=>{
  for(const e of game.events){
    const f=e.motion.frames;
    assert.equal(f[0].at,0);assert.equal(f.at(-1).at,1);
    for(let i=0;i<f.length;i++){
      if(i)assert.ok(f[i].at>=f[i-1].at);
      for(const p of f[i].players.flat())assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1);
    }
    const previous=game.events[e.index-1];
    if(previous?.period===e.period){assert.deepEqual(f[0].players,previous.motion.frames.at(-1).players);assert.deepEqual(e.motion.ballStart,previous.motion.ballEnd);}
    if(e.shotValue===3){const p=e.tactic.shot;assert.ok(Math.abs(p.y-.5)*50>=22||Math.hypot((1-52/872-p.x)*94,(.5-p.y)*50)>=23.75);}
    if(previous&&previous.reboundTeam===previous.team&&e.team===previous.team&&e.period===previous.period)assert.equal(e.shotClockStart,14);
    if(e.andOne){assert.equal(e.ftAttempt,1);assert.equal(e.points,e.shotValue+e.ftMade);}
    if(e.ftAttempt)assert.equal(e.freeThrows.filter(Boolean).length,e.ftMade);
  }
});
test('all possession animations render finite coordinates through shot, foul and rebound phases',()=>{
  const ctx=new Proxy({measureText:s=>({width:String(s).length*6})},{get(o,k){return o[k]??((...args)=>{for(const a of args)if(typeof a==='number')assert.ok(Number.isFinite(a),`${String(k)} got ${a}`);});}});
  globalThis.window={devicePixelRatio:1};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.Image=class{};
  try{
    const court=new Court({getContext:()=>ctx,getBoundingClientRect:()=>({width:1000,height:571})},lineups);
    for(const e of game.events)for(const p of [0,.28,.53,.72,.87,.97,1])court.draw(e,p,game.events[e.index-1]);
    court.draw(null,1,game.events.at(-1),true);court.destroy();
  }finally{delete globalThis.window;delete globalThis.ResizeObserver;delete globalThis.Image;}
});

function mockNeuralVoice(){
  const voice={available:true,state:'ready',message:'Ready',generated:[],played:[],cancellations:0,
    prepare(text,speaker,speed){const clip={text,speaker,speed};this.generated.push(clip);return Promise.resolve(clip);},
    play(clip,onend,energy){this.played.push({...clip,energy});this.onend=onend;},
    stop(){this.cancellations++;this.onend=null;},clearQueue(){},unlock:async()=>{},init:async()=>{},
  };return voice;
}
const flushSpeech=async()=>{await Promise.resolve();await Promise.resolve();};
test('announcer prepares neural speech ahead, but only plays observed events at 1x',async()=>{
  const voice=mockNeuralVoice(),announcer=new Announcer(voice);
  const update=(elapsed,speed=1,playing=true)=>announcer.update({game,elapsed,snap:snapshotAt(game,elapsed),lineups,names:['Home','Away'],playing,speed});
  update(0,10);await flushSpeech();assert.equal(voice.played.length,0);
  await announcer.prepare(game,0,lineups,['Home','Away']);
  update(game.events[0].duration*.1);await flushSpeech();assert.equal(voice.played.length,1);
  const result=announcer.plans.get(0).result.text;
  assert.ok(voice.generated.some(c=>c.text===result));
  assert.ok(voice.played.every(c=>c.text!==result));voice.onend();
  update(game.events[0].end-.001);await flushSpeech();assert.ok(voice.played.every(c=>c.text!==result));
  update(game.events[0].end);await flushSpeech();assert.equal(voice.played.at(-1).text,result);
  const count=voice.played.length,cancel=voice.cancellations;
  update(game.events[0].end+.1,100);await flushSpeech();assert.equal(voice.played.length,count);assert.ok(voice.cancellations>cancel);
  update(game.events[0].end+.2,1,false);assert.equal(announcer.active,false);
  announcer.enabled=false;update(game.events[1].end);await flushSpeech();assert.equal(voice.played.length,count);
});

test('announcer selections request three different neural voices with different playable previews',async()=>{
  const voice=mockNeuralVoice(),announcer=new Announcer(voice),samples=new Set();
  for(const style of ANNOUNCER_STYLES){
    announcer.setStyle(style.id);announcer.say('Curry puts up the three.');await flushSpeech();
    assert.equal(voice.played.at(-1).speaker,style.voice);
    const preview=VOICE_PREVIEWS[style.voice];assert.deepEqual(preview.map(p=>p.energy),['analysis','build','shot','clutch']);
    for(const segment of preview){const bytes=Buffer.from(segment.audio,'base64');assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE');assert.ok(bytes.length>12000);}
    samples.add(preview.map(p=>p.audio).join(''));
  }
  assert.equal(new Set(voice.played.map(c=>c.speaker)).size,3);assert.equal(samples.size,3);announcer.stop();
});

test('announcer finishes neural clips without cuts and cancels pending playback on pause',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  const voice=mockNeuralVoice(),announcer=new Announcer(voice);
  try{
    announcer.say('Curry, from three.');await flushSpeech();
    announcer.say('Knocks it down.',true);assert.equal(voice.played.length,1);assert.equal(voice.cancellations,0);
    assert.equal(announcer.say('Next setup.'),false);
    announcer.say('Edwards lays it in.',true);voice.onend();t.mock.timers.tick(140);await flushSpeech();
    assert.deepEqual(voice.played.map(c=>c.text),['Curry, from three.','Edwards lays it in.']);
    announcer.say('Stale result.',true);t.mock.timers.tick(4001);voice.onend();t.mock.timers.tick(140);await flushSpeech();assert.equal(voice.played.length,2);
    announcer.say('New play.');announcer.stop();await flushSpeech();assert.equal(voice.played.length,2);
  }finally{announcer.stop();t.mock.timers.reset();}
});

test('announcer fills the setup-to-shot gap, protects the shot call, and reacts to a made three',async()=>{
  const voice=mockNeuralVoice(),announcer=new Announcer(voice),base=game.events[0];
  const event={...base,index:0,team:0,period:1,start:0,end:20,duration:20,type:'three',made:true,shotValue:3,ftAttempt:0,points:3,scoreBefore:[0,0],score:[3,0],
    stats:base.stats.map(t=>t.map(p=>({...p,pts:999,tpm:999}))),
    tactic:{...base.tactic,action:'pickRoll'},motion:{...base.motion,releaseAt:.8,rimAt:.9}};
  const sample={...game,seed:989,events:[event]};
  const update=async elapsed=>{announcer.update({game:sample,elapsed,snap:snapshotAt(sample,elapsed),lineups,names:['Home','Away'],playing:true,speed:1});await flushSpeech();};
  await announcer.prepare(sample,0,lineups,['Home','Away']);
  await update(1.1);assert.equal(voice.played.length,1);voice.onend();
  await update(3);assert.equal(voice.played.at(-1).text,announcer.plans.get(0).color.text);
  assert.equal(voice.played.at(-1).energy,'analysis');assert.ok(!voice.played.at(-1).text.includes('999'));voice.onend();
  const count=voice.played.length;await update(15.5);assert.equal(voice.played.length,count);
  await update(16);assert.equal(voice.played.at(-1).energy,'shot');voice.onend();
  await update(20);assert.equal(voice.played.at(-1).energy,'highlight');announcer.stop();
});

test('announcer skips an analysis clip whose actual duration would overrun a shot',async()=>{
  const voice=mockNeuralVoice(),announcer=new Announcer(voice);
  voice.prepare=async text=>({text,samples:new Float32Array(24000*6),rate:24000});
  announcer.elapsed=8;announcer.say('Analysis that is six seconds long.',false,'analysis',4000,12);await flushSpeech();
  assert.equal(voice.played.length,0);assert.equal(announcer.callToken,null);
  announcer.say('For three!',false,'shot');await flushSpeech();assert.equal(voice.played.length,1);announcer.stop();
});

test('announcer audio applies stronger pitch contours and emphasis to highlight calls',()=>{
  const scheduled=[];
  const param=()=>({value:0,setValueAtTime(v,t){assert.ok(Number.isFinite(v)&&Number.isFinite(t));scheduled.push(v);},linearRampToValueAtTime(v,t){assert.ok(Number.isFinite(v)&&Number.isFinite(t));scheduled.push(v);}});
  const node=()=>({connect(){},disconnect(){},start(){},stop(){}});
  const voice=new NeuralVoice();voice.context={currentTime:1,destination:{},createBufferSource:()=>({...node(),detune:param()}),createBiquadFilter:()=>({...node(),frequency:param(),Q:param(),gain:param()}),createGain:()=>({...node(),gain:param()}),createDynamicsCompressor:()=>({...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()})};
  voice.playBuffer({duration:4},()=>{},'analysis');const calm=Math.max(...scheduled);scheduled.length=0;
  voice.playBuffer({duration:4},()=>{},'clutch');assert.ok(Math.max(...scheduled)>calm+70);voice.stop();
});
