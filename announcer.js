import {NeuralVoice} from './neural-voice.js';
import {VOICE_PREVIEWS} from './voice-previews.js';
import {speechDelivery} from './speech-delivery.js';
import {STUDIO_CALLS} from './studio-calls.js';
import {broadcastMoment} from './broadcast-moments.js';

// Three different learned voices, not renamed system speech or celebrity clones.
// Keep the saved style IDs so existing games retain their selection.
export const ANNOUNCER_STYLES=[
  {id:'breen',name:'Michael · Play-by-play',description:'Broadcast rhythm · emphatic big moments',voice:'am_michael',rate:1.03,three:['Got it! From downtown!','He knocks it down!','Yes! A three-pointer!'],dunk:['Oh, he throws it down!','Up strong! What a finish!']},
  {id:'harlan',name:'Fenrir · Arena energy',description:'Big reactions · rising excitement',voice:'am_fenrir',rate:1.06,three:['Oh, he drills it!','From deep... got it!','Lets it fly, and buries it!'],dunk:['Oh! That is a powerful finish!','He rises up... and throws it down!']},
  {id:'eagle',name:'Puck · Courtside',description:'Quick reads · animated, lively delivery',voice:'am_puck',rate:1.05,three:['On the money! A triple!','Three ball... yes!','Right down the middle!'],dunk:['Elevates! And finishes with force!','Oh, a big finish at the rim!']},
];
const surname=name=>name.trim().replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/i,'').split(/\s+/).at(-1);
function broadcastName(player,lineups){
  const familiar={'Giannis Antetokounmpo':'Giannis','Shai Gilgeous-Alexander':'Shai','LeBron James':'LeBron'};
  const short=familiar[player.name]??surname(player.name);
  return lineups.flat().filter(p=>(familiar[p.name]??surname(p.name))===short).length>1?player.name:short;
}
export class Announcer {
  constructor(voice=new NeuralVoice()){
    this.voice=voice;this.available=voice.available;this.onchange=()=>{};
    voice.onchange=()=>this.onchange();
    this.styleId='breen';this.enabled=true;this.active=false;this.seed=null;
    this.lastCompleted=-1;this.setup=-1;this.shot=-1;this.color=-1;this.bridge=-1;this.warmIndex=null;this.elapsed=0;
    this.plans=new Map();this.lastPhrases=new Map();this.studioBuffers=new Map();
    this.preparedCalls=new Map();this.readyCalls=new Map();this.recentStudio=[];this.lastVoiceEnd=-Infinity;
    this.onvoice=()=>{};this.onpreview=()=>{};
    this.serial=0;this.callToken=null;this.pendingCall=null;this.speechTimer=null;this.previewing=false;
  }
  get style(){return ANNOUNCER_STYLES.find(s=>s.id===this.styleId)??ANNOUNCER_STYLES[0];}
  get status(){return this.previewing?`Previewing ${this.style.name.split(' · ')[0]} · neural voice`:this.voice.message;}
  setStyle(id){
    if(!ANNOUNCER_STYLES.some(s=>s.id===id))return false;
    this.stop();this.styleId=id;this.plans.clear();this.preparedCalls.clear();this.readyCalls.clear();this.onchange();return true;
  }
  async preview(){
    this.stop();const token=this.serial;this.previewing=true;this.onchange();
    this.onpreview('unlock');
    try{
      await this.voice.unlock();
      const segments=[VOICE_PREVIEWS[this.style.voice][1],this.studioLine('shot-three')??VOICE_PREVIEWS[this.style.voice][2],STUDIO_CALLS['three-1'],this.studioLine('tension')??VOICE_PREVIEWS[this.style.voice][0],STUDIO_CALLS['lead-1']];
      const buffers=await Promise.all(segments.map(s=>this.voice.decodePreview(s.audio)));
      if(token!==this.serial)return;
      this.onpreview('start');
      const playSegment=index=>{
        if(token!==this.serial)return;
        if(index>=segments.length){this.previewing=false;this.active=false;this.onvoice(false);this.onpreview('stop');this.onchange();return;}
        this.active=true;
        this.onvoice(true);this.onpreview(segments[index].energy);
        this.voice.playBuffer(buffers[index],()=>{
          if(token!==this.serial)return;
          this.onvoice(false);
          this.speechTimer=setTimeout(()=>{this.speechTimer=null;playSegment(index+1);},65);
        },segments[index].energy,!!segments[index].id);
      };
      playSegment(0);
    }catch{if(token===this.serial){this.previewing=false;this.onvoice(false);this.onpreview('stop');this.voice.status('error','Audio could not start. Click Preview voice to retry.');}}
  }
  stop(){
    this.serial++;this.active=false;this.callToken=null;this.pendingCall=null;this.previewing=false;
    this.lastVoiceEnd=-Infinity;
    clearTimeout(this.speechTimer);this.speechTimer=null;this.warmIndex=null;
    this.voice.stop();this.voice.clearQueue();
    this.onvoice(false);this.onpreview('stop');
  }
  pick(key,phrases){
    const choices=phrases.filter(p=>p!==this.lastPhrases.get(key));
    const phrase=(choices.length?choices:phrases)[Math.floor(Math.random()*(choices.length||phrases.length))];
    this.lastPhrases.set(key,phrase);return phrase;
  }
  studioLine(kind){
    const ids=Object.values(STUDIO_CALLS).filter(c=>c.kind===kind).map(c=>c.id);
    return ids.length?STUDIO_CALLS[this.pick('studio-'+kind,ids)]:null;
  }
  callKey(call){return call.clip?`studio:${call.clip}`:JSON.stringify([call.voice??this.style.voice,call.speed??this.style.rate*speechDelivery(call.energy).pace,call.text]);}
  clipDuration(clip,call){return clip.duration??(clip.samples?clip.samples.length/clip.rate:call.text.split(/\s+/).length/2.7);}
  prepareCall(call,priority=false){
    const key=this.callKey(call);
    if(this.preparedCalls.has(key))return this.preparedCalls.get(key);
    let job;
    if(call.clip&&this.voice.decodePreview){
      if(!this.studioBuffers.has(call.clip))this.studioBuffers.set(call.clip,this.voice.decodePreview(STUDIO_CALLS[call.clip].audio).then(buffer=>({buffer,duration:buffer.duration})).catch(error=>{this.studioBuffers.delete(call.clip);throw error;}));
      job=this.studioBuffers.get(call.clip);
    }else job=this.voice.prepare(call.text,call.voice??this.style.voice,call.speed??this.style.rate*speechDelivery(call.energy).pace,priority);
    const promise=job.then(clip=>{
      if(clip)this.readyCalls.set(key,clip);
      else this.preparedCalls.delete(key);
      return clip;
    }).catch(error=>{this.preparedCalls.delete(key);throw error;});
    this.preparedCalls.set(key,promise);
    // Keep reusable studio clips, plus a short rolling window of dynamic names/stats.
    const dynamic=[...this.readyCalls.keys()].filter(k=>!k.startsWith('studio:'));
    for(const old of dynamic.slice(0,Math.max(0,dynamic.length-64))){this.readyCalls.delete(old);this.preparedCalls.delete(old);}
    return promise;
  }
  async warmStudio(){
    if(!this.voice.decodePreview)return;
    await Promise.all(Object.values(STUDIO_CALLS).map(c=>this.prepareCall({...c,clip:c.id})));
  }
  tryCall(call,deadline=null){
    if(!call||this.callToken!==null||this.speechTimer||this.pendingCall)return false;
    const clip=this.readyCalls.get(this.callKey(call));
    if(!clip){this.prepareCall(call).catch(()=>{});return false;}
    if(deadline!==null&&this.elapsed+this.clipDuration(clip,call)*(call.clip?1:1.04)+.05>deadline)return false;
    return this.say(call.text,false,call.energy,4000,deadline,call.clip);
  }
  fillSilence(e,plan){
    if(this.callToken!==null||this.speechTimer||this.pendingCall||this.elapsed-this.lastVoiceEnd<.065)return false;
    const beforeShot=!plan.shot||this.elapsed<plan.shot.at;
    // A short sentence can finish just across a visual release or possession
    // boundary. The shot/result then follows naturally without cutting voices.
    const deadline=beforeShot?(plan.shot?.at??e.end)+.6:e.end+.4;
    const remaining=deadline-this.elapsed-.06;
    if(remaining<.55)return false;
    const periodEnd=e.period<=4?e.period*720:2880+(e.period-4)*300;
    const tense=e.period>=3&&periodEnd-this.elapsed<180&&Math.abs(e.scoreBefore[0]-e.scoreBefore[1])<=8;
    const kinds=beforeShot?[...(tense?['tension']:[]),`tactical-${e.tactic.action}`,'filler']:e.ftAttempt?['free-throw-wait','flight']:['flight'];
    const candidates=Object.values(STUDIO_CALLS).filter(c=>kinds.includes(c.kind)||(!beforeShot&&['filler-1','filler-3'].includes(c.id))).flatMap(c=>{
      const call={...c,clip:c.id},clip=this.readyCalls.get(this.callKey(call));
      if(!clip)return [];
      const duration=this.clipDuration(clip,call);
      return duration<=remaining?[{call,duration}]:[];
    });
    // Avoid reusing recent lines, then prefer a clip that makes good use of the
    // available seconds. Short clips can fill another gap in the SAME possession.
    const fresh=candidates.filter(c=>!this.recentStudio.includes(c.call.clip));
    const choices=(fresh.length?fresh:candidates.filter(c=>!this.recentStudio.slice(remaining<1.6?-1:-3).includes(c.call.clip))).sort((a,b)=>b.duration-a.duration);
    if(!choices.length)return false;
    const nearBest=choices.filter(c=>c.duration>=choices[0].duration-.7).slice(0,4);
    const chosen=nearBest[Math.floor(Math.random()*nearBest.length)].call;
    return this.tryCall(chosen,deadline);
  }
  say(text,priority=false,energy='normal',expiresIn=4000,deadline=null,clip=null){
    if(!this.available||!this.enabled||!text)return false;
    const call={text,energy,expires:Date.now()+expiresIn,voice:this.style.voice,speed:this.style.rate*speechDelivery(energy).pace,deadline,clip};
    if(this.callToken!==null||this.speechTimer){if(!priority)return false;this.pendingCall=call;return true;}
    this.speak(call);return true;
  }
  speak(call){
    const token=++this.serial;this.callToken=token;this.active=true;
    const finished=()=>{
      if(this.callToken!==token)return;
      this.callToken=null;
      this.lastVoiceEnd=this.elapsed;
      this.onvoice(false);
      if(!this.pendingCall)return;
      this.speechTimer=setTimeout(()=>{
        this.speechTimer=null;const next=this.pendingCall;this.pendingCall=null;
        if(this.active&&next&&Date.now()<=next.expires)this.speak(next);
      },65);
    };
    this.prepareCall(call,true).then(clip=>{
      if(token!==this.serial||!this.active)return;
      if(!clip||Date.now()>call.expires){finished();return;}
      // Analysis must finish before the next shot call. Use the actual generated
      // audio length, allowing for the small pitch contour's effect on duration.
      const duration=this.clipDuration(clip,call);
      if(call.deadline!==null&&this.elapsed+duration*(call.clip?1:1.04)>call.deadline){finished();return;}
      if(call.clip){this.recentStudio.push(call.clip);if(this.recentStudio.length>18)this.recentStudio.shift();}
      this.onvoice(true);
      if(clip.buffer)this.voice.playBuffer(clip.buffer,finished,call.energy,true);
      else this.voice.play(clip,finished,call.energy);
    }).catch(()=>{if(token===this.serial){this.callToken=null;this.pendingCall=null;this.onvoice(false);this.onchange();}});
  }
  resultCall(e,lineups,{released=false,clutch=false}={}){
    const name=(team,index)=>broadcastName(lineups[team][index],lineups);
    const player=name(e.team,e.shooter),defender=name(1-e.team,e.defender);
    let call;
    if(e.type==='turnover'){
      call=e.offensiveFoul?`Offensive foul on ${player}. Going the other way.`:e.stolen?this.pick('steal',[`Picked off by ${defender}! Going the other way!`,`${defender} takes it away! Here we go!`,`Stolen! ${defender} read that pass perfectly!`]):this.pick('turnover',[`${player} loses it out of bounds.`,`${player} throws it away.`,`Turnover. ${player} couldn't find the pass.`]);
    }else if(e.ftAttempt){
      const atLine=e.ftMade===e.ftAttempt?(e.ftAttempt===1?'hits the free throw':e.ftAttempt===2?'makes both':'hits all three'):e.ftMade===0?(e.ftAttempt===1?'misses the free throw':e.ftAttempt===2?'misses both':'misses all three'):`makes ${e.ftMade===1?'one':'two'} of ${e.ftAttempt===2?'two':'three'}`;
      call=e.andOne?`Count it! ${player} scores through the foul, and ${atLine}!`:`${player} ${atLine}.`;
    }else if(e.type==='foul'){
      call=e.intentionalFoul?'They stop the clock with a foul. Ball on the side.':this.pick('foul',[`A foul on ${defender}. They'll inbound it.`,`${defender} called for the foul. Ball on the side.`]);
    }else if(e.made){
      if(e.shotValue===3||e.type==='dunk'){
        call=this.pick(e.shotValue===3?'three':'dunk',e.shotValue===3?this.style.three:this.style.dunk);
        if(!released)call=`${player}... ${call}`;
      }else{
        const phrases=e.type==='jumper'?[`${player} pulls up... and knocks it down!`,`${player}, yes! Good on the jumper.`,`That one falls for ${player}. Nice touch!`]:[`${player} takes it inside, and scores!`,`${player} gets it to go!`,`Good finish! ${player} gets the two.`];
        call=this.pick(e.type,phrases);
      }
      if(clutch&&e.score[e.team]===e.score[1-e.team])call+=" And we are tied! What a moment!";
      else if(clutch&&e.scoreBefore[e.team]<=e.scoreBefore[1-e.team]&&e.score[e.team]>e.score[1-e.team])call+=' He gives them the lead! This is getting good!';
      else if(e.passer!==null&&e.index%4===0)call+=` Nice feed from ${name(e.team,e.passer)}.`;
    }else if(e.blocked){
      call=this.pick('block',[`Denied! ${defender} sends it back!`,`Oh, what a block by ${defender}!`,`${defender} gets there! Not this time!`]);
    }else{
      call=this.pick('miss',released?['No good.',"Won't go.","Can't get it to fall."]:[`Oh, ${player} cannot get it to fall.`,`No good from ${player}.`,`${player} can't connect this time.`]);
    }
    if(e.rebounder!==null){
      const rebounder=name(e.reboundTeam,e.rebounder);
      call+=e.reboundTeam===e.team?` But ${rebounder} keeps it alive! Another chance!`:this.pick('rebound',[` ${rebounder} pulls it down.`,` ${rebounder} has the rebound.`,` ${rebounder} comes away with the board.`]);
    }
    return call;
  }
  colorCall(e,game,lineups){
    const p=lineups[e.team][e.shooter],player=broadcastName(p,lineups);
    const prior=game.events[e.index-1]?.stats??game.initialStats,box=prior[e.team][e.shooter];
    const margin=e.scoreBefore[e.team]-e.scoreBefore[1-e.team];
    const remaining=(e.period<=4?e.period*720:2880+(e.period-4)*300)-e.start;
    const tactical={
      pickRoll:["Watch the help defender here. That screen can open up either side.","Make the defense choose. Step up to the ball, or protect the rim."],
      driveKick:["Get into the paint, make the defense help, then find that open man.","The drive draws attention. Now watch what opens up on the outside."],
      post:["Give him room to work down there. Let's see if the double-team comes.","This is where patience matters. Get your position, then make your move."],
      cut:["Watch the movement away from the ball. Those cuts make a defense work.","Turn your head for a second, and that cutter can be gone."],
      motion:["Keep it moving. Make that defense shift, and the opening will come.","Good offense takes all five. Screens, cuts, and one more pass."],
      isolation:["A little space, one defender. Let's see who wins this matchup.","It's a one-on-one battle here. Everybody else has to stay ready."],
      transition:["Get down the floor before the defense can get organized.","Find your man and protect the basket. The defense has to recover."],
      putback:["An extra possession can change everything. They've got another opportunity."],
    };
    const calls=[...(tactical[e.tactic.action]??tactical.motion)];
    if(box.pts>=10)calls.push(`${player} has ${box.pts} points already. He's giving that defense plenty to think about.`);
    if(box.tpm>=2)calls.push(`${player} has knocked down ${box.tpm} threes. You cannot lose track of him out there.`);
    if(box.reb>=4)calls.push(`${player} has ${box.reb} rebounds. Those extra efforts are making a difference.`);
    if(box.ast>=3)calls.push(`${player} has ${box.ast} assists. He's finding his teammates and keeping everybody involved.`);
    const stats=p.seasonStats;
    if(stats?.tpa>=60)calls.push(`${player} can shoot it. His NBA numbers show ${Math.round(100*stats.tpm/stats.tpa)} percent from three.`);
    if(e.period>=4&&remaining<=120&&Math.abs(margin)<=6)return this.pick('clutch-color',margin===0?["All square! This is where every possession starts to feel bigger.","Tie game. Take a breath, get organized, and make this possession count."]:[`Only ${Math.abs(margin)} points in it. You can feel how much this possession matters.`,"One good stop, one good shot. That's how you finish a close game."]);
    if(remaining<=24)return "Not much time left in the quarter. They've got to be aware of the clock.";
    if(Math.abs(margin)>=12)calls.push(margin>0?"They've built a good lead. Keep moving the ball and make them work.":"They need stops at one end and good shots at the other. One possession at a time.");
    if(e.index<4)calls.push("Both teams finding their rhythm. Let's see who settles into this game first.");
    return this.pick('color',calls);
  }
  plan(e,game,lineups,names){
    if(this.plans.has(e.index))return this.plans.get(e.index);
    const player=broadcastName(lineups[e.team][e.shooter],lineups),handler=broadcastName(lineups[e.team][e.tactic.handler],lineups);
    const setup=e.tactic.action==='putback'?`${player}, another chance!`:e.transition?`${handler} pushes ahead!`:e.motion.advance?`${handler} brings it up.`:`${handler}, on the ball.`;
    const release=e.ftAttempt&&!e.andOne?e.motion.freeThrowStart:e.motion.releaseAt;
    const releaseEnd=e.ftAttempt?e.motion.freeThrowEnd:e.motion.rimAt;
    const shot=e.ftAttempt&&!e.andOne?`${player}, at the line.`:e.shotValue===3?`${player}... ${e.tactic.zone==='corner3'?'corner three':'for three'}!`:e.type==='dunk'?`${player}, to the rim!`:e.type==='jumper'?`${player} pulls up... lets it go!`:e.type==='layup'||e.andOne?`${player} goes up!`:null;
    const periodEnd=e.period<=4?e.period*720:2880+(e.period-4)*300;
    const clutch=e.period>=4&&periodEnd-e.end<=120&&Math.abs(e.scoreBefore[0]-e.scoreBefore[1])<=5;
    let result=this.resultCall(e,lineups,{clutch});
    if(e.end===game.duration)result=`And that is it! ${Math.abs(game.score[0]-game.score[1])<=6?'What a finish! ':''}${names[game.winner]} takes the win, ${game.score[game.winner]} to ${game.score[1-game.winner]}!`;
    else if(e.end===periodEnd)result=e.period>=4?`We are not done! ${e.score[0]} apiece. We're going to ${e.period>4?'another overtime':'overtime'}!`:`That's ${e.period===2?'halftime':`the end of the ${['first','second','third'][e.period-1]} quarter`}. ${names[0]}, ${e.score[0]}. ${names[1]}, ${e.score[1]}.`;
    else if(e.points&&e.index%7===0)result+=` ${names[e.team]}, ${e.score[e.team]}. ${names[1-e.team]}, ${e.score[1-e.team]}.`;
    const shotAt=e.start+release*e.duration,setupAt=e.start;
    const colorAt=setupAt,colorUntil=shotAt-.05;
    const reaction=this.studioLine(broadcastMoment(e,game));
    const shotVoice=this.studioLine(e.ftAttempt&&!e.andOne?'shot-freeThrow':e.shotValue===3?'shot-three':e.type==='dunk'||e.type==='layup'||e.andOne?'shot-rim':'shot-jumper');
    const planned={
      setup:{text:setup,at:setupAt,until:e.start+e.duration*Math.min(.42,e.motion.releaseAt),energy:e.transition||clutch?'build':'normal'},
      color:colorUntil-colorAt>=3&&e.index%5===0?{text:this.colorCall(e,game,lineups),at:colorAt,until:colorUntil,energy:clutch?'build':'analysis'}:null,
      bridge:colorUntil-colorAt>=1.8?{text:this.pick('bridge',["Looking for an opening.","Make the defense work.","Everybody staying ready.","Let's see how they play it."]),at:colorAt+.15,until:colorUntil,energy:clutch?'build':'normal'}:null,
      shot:shot?{text:shotVoice?.text??shot,clip:shotVoice?.id,at:shotAt,until:e.start+releaseEnd*e.duration,energy:shotVoice?.energy??(clutch?'build':e.ftAttempt?'normal':'shot')}:null,
      result:{text:reaction?.text??result,clip:reaction?.id,at:e.end,until:e.end+4,energy:reaction?.energy??(e.end===game.duration?'celebration':clutch&&e.points?'clutch':e.made&&(e.shotValue===3||e.type==='dunk'||e.andOne)||e.blocked||e.stolen?'highlight':!e.made&&(e.shotValue||e.ftAttempt)?'disappointment':'normal')},
    };
    this.plans.set(e.index,planned);return planned;
  }
  sync(game,completed){
    if(this.seed===game.seed)return;
    this.stop();this.seed=game.seed;this.lastCompleted=completed;this.setup=-1;this.shot=-1;this.color=-1;this.bridge=-1;
    this.plans.clear();this.lastPhrases.clear();
  }
  upcoming(game,elapsed,lineups,names){
    const index=game.events.findIndex(e=>e.end>elapsed);
    if(index<0)return [];
    return game.events.slice(index,index+4).flatMap(e=>{const p=this.plan(e,game,lineups,names);return [p.setup,p.color,p.shot,p.result];}).filter(c=>c&&(c.at>=elapsed||c.until>elapsed)).sort((a,b)=>a.at-b.at);
  }
  async prepare(game,elapsed,lineups,names){
    if(this.previewing)this.stop();
    this.elapsed=elapsed;
    const index=game.events.findIndex(e=>e.end>elapsed);
    this.sync(game,index<0?game.events.length-1:index-1);
    await this.voice.unlock();
    await Promise.all([this.warmStudio(),this.voice.init()]);
    const calls=this.upcoming(game,elapsed,lineups,names);
    const jobs=calls.map(c=>this.prepareCall(c));
    jobs.forEach(job=>job.catch(()=>{}));
    await Promise.all(jobs.slice(0,2));
  }
  update({game,elapsed,snap,lineups,names,playing,speed}){
    this.elapsed=elapsed;this.sync(game,snap.completed);
    if(!playing||speed!==1||!this.enabled||!this.available){this.stop();this.lastCompleted=snap.completed;return;}
    this.active=true;
    if(this.warmIndex!==snap.current?.index){
      this.warmIndex=snap.current?.index;
      // Generate upcoming lines silently. Playback still waits for the visible
      // release or completed scoreboard event, with no future-score spoilers.
      for(const call of this.upcoming(game,elapsed,lineups,names))this.prepareCall(call).catch(()=>{});
      for(const index of this.plans.keys())if(index<snap.completed-2)this.plans.delete(index);
    }
    if(snap.completed>this.lastCompleted){
      this.lastCompleted=snap.completed;
      const call=this.plan(game.events[snap.completed],game,lineups,names).result;
      this.say(call.text,true,call.energy,elapsed>=game.duration?12000:4000,null,call.clip);return;
    }
    const e=snap.current;if(!e)return;
    const plan=this.plan(e,game,lineups,names);
    if(this.callToken!==null||this.speechTimer||this.pendingCall||elapsed-this.lastVoiceEnd<.065)return;
    if(this.shot!==e.index&&plan.shot&&elapsed>=plan.shot.at&&elapsed<plan.shot.until){
      if(this.tryCall(plan.shot,e.end+.2)){this.shot=e.index;return;}
    }
    if(this.setup!==e.index&&elapsed>=plan.setup.at&&elapsed<plan.setup.until){
      if(this.tryCall(plan.setup,plan.shot?.at??e.end)){this.setup=e.index;return;}
    }
    if(this.color!==e.index&&plan.color&&elapsed<plan.color.until){
      if(this.tryCall(plan.color,plan.color.until)){this.color=e.index;return;}
    }
    this.fillSilence(e,plan);
  }
}
