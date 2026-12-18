// Tactical choices and court coordinates are modeled; season totals remain
// the source for player usage and shooting ability. Coordinates face right.
const playClamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function playChoice(rng,weights){let n=rng()*weights.reduce((a,b)=>a+b,0);for(let i=0;i<weights.length;i++){n-=weights[i];if(n<0)return i;}return weights.length-1;}
export const PLAY_NAMES={pickRoll:'PICK & ROLL',driveKick:'DRIVE & KICK',post:'POST UP',cut:'BACKDOOR CUT',motion:'OFF-BALL SCREEN',isolation:'ISOLATION',transition:'FAST BREAK',putback:'SECOND CHANCE',inbound:'INBOUND PLAY'};
export function choosePlay(lineups,team,shooter,isThree,context,rng){
  const players=lineups[team],p=players[shooter],b=p.basketball;
  const creators=players.map((other,i)=>i===shooter?0:other.basketball.ast36);
  let handler=shooter,action='isolation';
  if(context.putback)action='putback';
  else if(context.transition){action='transition';handler=playChoice(rng,players.map(other=>Math.pow(other.basketball.ast36,1.4)*(other.positions.includes('PG')?1.5:1)));}
  else if(isThree){action=rng()<.56?'driveKick':'motion';handler=playChoice(rng,creators);if(rng()<.25){action='pickRoll';handler=shooter;}}
  else if(p.positions.includes('C')||p.positions.includes('PF')){action=rng()<.58?'pickRoll':'post';handler=playChoice(rng,creators);}
  else {action=['pickRoll','isolation','cut'][playChoice(rng,[.5,.3,.2])];if(action==='cut')handler=playChoice(rng,creators);}
  const screener=playChoice(rng,players.map((other,i)=>i===handler?0:Math.max(.1,other.basketball.orb36)*(other.positions.includes('C')?2:1)));
  const side=rng()<.5?-1:1;
  const rimShare=playClamp(b.twoPct*1.6-.38+(p.positions.includes('C')?.2:0),.25,.92);
  const atRim=!isThree&&(context.putback||context.transition||action==='cut'||rng()<rimShare);
  const zone=isThree?(action==='driveKick'&&rng()<.55?'corner3':'arc3'):atRim?'rim':'midrange';
  let shot;
  if(zone==='corner3')shot={x:.89,y:side<0?.052:.948};
  else if(zone==='arc3'){const angle=side*(.08+rng()*.90),distance=25+rng()*2;shot={x:.944-Math.cos(angle)*distance/94,y:.5+Math.sin(angle)*distance/50};}
  else if(zone==='rim')shot={x:.913+rng()*.02,y:.5+side*(.025+rng()*.065)};
  else {const angle=side*(.25+rng()*.70),distance=11+rng()*8;shot={x:.944-Math.cos(angle)*distance/94,y:.5+Math.sin(angle)*distance/50};}
  const defensiveSkill=lineups[1-team][shooter].skills.defense;
  const execution=(players[handler].skills.creation-78)/100;
  const contest=playClamp(.5+(defensiveSkill-78)/110-execution*.3+(rng()-.5)*.45-(context.transition?.22:0)-(action==='driveKick'?.08:0),.08,.95);
  const parts=String(p.height).match(/(\d+)'\s*(\d+)/),height=parts?+parts[1]*12+(+parts[2]):78;
  const dunkChance=height<77?.008:playClamp((height-75)*.055+(p.skills.inside-85)*.007,.04,.58);
  const shotType=isThree?'three':atRim?(rng()<dunkChance?'dunk':'layup'):'jumper';
  return {action,handler,screener,side,zone,shot,contest,rimShare,shotType};
}
const playCopy=teams=>teams.map(t=>t.map(p=>({...p})));
export function choreograph(event,lineups,previous,rng){
  const team=event.team,defense=1-team,t=event.tactic,right=(team===0)===(event.period<=2);
  const convert=p=>({x:right?p.x:1-p.x,y:p.y});
  const raw=[[.65,.5],[.87,.07],[.72,.88],[.76,.19],[.87,.66]].map(([x,y])=>({x,y}));
  for(let i=3;i<5;i++)if(lineups[team][i].basketball.threeShare>.33)raw[i]={x:i===3?.70:.71,y:i===3?.16:.78};
  raw[t.handler]={x:.65,y:.5+t.side*.07};
  if(t.action==='pickRoll')raw[t.screener]={x:.715,y:.5+t.side*.10};
  const mark=spots=>spots.map((p,i)=>({x:playClamp(p.x+(i===event.shooter?.047:.035),.08,.968),y:p.y+(.5-p.y)*(i===event.shooter?.05:.15)}));
  const setup=[[],[]];setup[team]=raw.map(convert);setup[defense]=mark(raw).map(convert);
  const attack=playCopy(setup),release=playCopy(setup);
  if(['pickRoll','driveKick'].includes(t.action))attack[team][t.handler]=convert({x:.79,y:.5+t.side*.08});
  if(t.action==='pickRoll'){
    attack[team][t.screener]=convert({x:.79,y:.5-t.side*.08});
    attack[defense][t.handler]=convert({x:.75,y:.5+t.side*.20});
    release[team][t.screener]=convert({x:.88,y:.5-t.side*.14});
  }
  if(t.handler!==event.shooter)release[team][t.handler]=attack[team][t.handler];
  if(t.action==='post')attack[team][event.shooter]=convert({x:.86,y:.5+t.side*.20});
  if(t.action==='cut')attack[team][event.shooter]=convert({x:.81,y:.5+t.side*.24});
  if(t.action==='motion')attack[team][event.shooter]=convert({x:.72,y:.5-t.side*.27});
  release[team][event.shooter]=convert(t.shot);
  // Mark the actual contesting player, including help blocks and switches.
  release[defense][event.defender]=convert({x:playClamp(t.shot.x+.020+(1-t.contest)*.043,.05,.97),y:playClamp(t.shot.y+t.side*.022,.05,.95)});
  if(t.zone==='rim'){
    const helper=lineups[defense].reduce((best,p,i)=>i!==event.defender&&p.basketball.blk36>lineups[defense][best].basketball.blk36?i:best,event.defender===4?3:4);
    release[defense][helper]=convert({x:.925,y:.5-t.side*.09});
  }
  if(t.action==='driveKick'&&t.handler!==event.shooter){attack[defense][event.defender]=convert({x:.83,y:.5+t.side*.12});}
  const recovery=playCopy(release);
  // Hoop positions match Court.floor exactly.
  const basket=convert({x:1-52/872,y:.5});
  let reboundPoint=null,ballEnd={team:defense,index:4};
  if(event.rebounder!==null){
    const long=event.shotValue===3;
    reboundPoint=convert({x:long?.78+rng()*.09:.87+rng()*.055,y:.5+(rng()-.5)*(long?.55:.28)});
    recovery[event.reboundTeam][event.rebounder]={...reboundPoint};
    ballEnd={team:event.reboundTeam,index:event.rebounder};
    for(let owner=0;owner<2;owner++)for(let i=0;i<5;i++){
      if(owner===event.reboundTeam&&i===event.rebounder)continue;
      if(lineups[owner][i].basketball[owner===team?'orb36':'drb36']>(owner===team?1.5:4))recovery[owner][i]=convert({x:.83+(i%3)*.035,y:.28+i*.09+(owner===team?-.025:.025)});
    }
  } else if(event.type==='turnover') {
    ballEnd={team:defense,index:event.defender};
    recovery[defense][event.defender]={x:release[team][event.shooter].x+(right?.015:-.015),y:playClamp(release[team][event.shooter].y+.04,.05,.95)};
  } else if(event.type==='foul')ballEnd={team,index:t.handler};
  else recovery[defense][4]=convert({x:.976,y:.5});
  const isFT=event.ftAttempt>0;
  let freeThrow=null;
  if(isFT){
    freeThrow=playCopy(release);freeThrow[team][event.shooter]=convert({x:.80,y:.5});
    const slots=[{x:.90,y:.32},{x:.90,y:.68},{x:.855,y:.32},{x:.855,y:.68},{x:.73,y:.18},{x:.70,y:.78},{x:.66,y:.40},{x:.66,y:.60},{x:.73,y:.84}];
    let n=0;for(const owner of [defense,team])for(let i=0;i<5;i++)if(owner!==team||i!==event.shooter)freeThrow[owner][i]=convert(slots[n++]);
    for(let owner=0;owner<2;owner++)for(let i=0;i<5;i++)if(!(owner===event.reboundTeam&&i===event.rebounder)&&!(owner===ballEnd.team&&i===ballEnd.index))recovery[owner][i]={...freeThrow[owner][i]};
  }
  const samePeriod=previous?.period===event.period;
  const initial=samePeriod?playCopy(previous.motion.frames.at(-1).players):playCopy(setup);
  if(!samePeriod)for(const owner of [team,defense])for(let i=0;i<5;i++)initial[owner][i]=convert({x:owner===team?.22+i*.065:.51+i*.065,y:.15+i*.17});
  const ballStart=samePeriod?previous.motion.ballEnd:{team,index:t.handler};
  const advance=samePeriod&&previous.team!==team&&!event.intentionalFoul;
  const attackX=p=>right?p.x:1-p.x;
  const backcourtDistance=Math.max(0,.65-attackX(initial[team][t.handler]))*94;
  const inbound=advance&&previous.points>0;
  const travelSeconds=(inbound?1.0:.55)+backcourtDistance/(event.transition?20:15);
  const entryEnd=advance?playClamp(travelSeconds/event.duration,.32,.57):.27;
  // Keep enough of the possession on screen to show the outlet, the run
  // through midcourt, and the defense recovering into its assignments.
  const remap=at=>at<.27?at/.27*entryEnd:entryEnd+(at-.27)*(1-entryEnd)/.73;
  const releaseAt=remap(isFT?(event.andOne?.44:.32):(event.transition?.58:.69));
  const rimAt=remap(isFT?.57:(event.transition?.58:.69)+.14);
  const passes=[],frames=[{at:0,players:initial}];
  let outletEnd=0,midcourtAt=0;
  if(advance){
    if(ballStart.team===team&&ballStart.index!==t.handler){
      const trailing=ballStart.index,spot=setup[team][trailing];
      setup[team][trailing]=convert({x:Math.min(.66,attackX(spot)),y:spot.y});
    }
    const gather=playCopy(initial),midcourt=playCopy(initial);
    const lanes=[.50,.14,.86,.29,.71];
    for(const owner of [team,defense])for(let i=0;i<5;i++){
      const start=initial[owner][i],x=attackX(start),isHandler=owner===team&&i===t.handler;
      const isOutlet=owner===team&&i===ballStart.index&&i!==t.handler;
      const lane=isHandler?.5+t.side*.07:lanes[i];
      const firstX=isOutlet?x:Math.min(.52,x+(owner===defense?.11:isHandler?.055:.085));
      gather[owner][i]=convert({x:firstX,y:start.y+(lane-start.y)*(isOutlet?0:.28)});
      let midX;
      if(owner===team)midX=isHandler?.50:isOutlet?.40:i===4?.55:i===3?.57:.64;
      else midX=i===4?.79:i===3?.73:i===t.handler?.58:.67;
      // Defenders retreat toward the paint first; wings fill wide lanes.
      const midY=owner===defense?.5+(lane-.5)*.62:lane;
      midcourt[owner][i]=convert({x:Math.max(x,midX),y:midY});
    }
    const gatherAt=entryEnd*.19;outletEnd=entryEnd*.38;midcourtAt=entryEnd*.71;
    if(ballStart.team===team&&ballStart.index!==t.handler)passes.push({from:ballStart.index,to:t.handler,start:entryEnd*.13,end:outletEnd,kind:inbound?'inbound':'outlet'});
    frames.push({at:gatherAt,players:gather},{at:midcourtAt,players:midcourt});
  }else if(ballStart.team===team&&ballStart.index!==t.handler){
    passes.push({from:ballStart.index,to:t.handler,start:.02,end:isFT?.11:.19,kind:'entry'});
  }
  if(t.handler!==event.shooter&&event.type!=='foul')passes.push({from:t.handler,to:event.shooter,start:remap(Math.max(.20,(isFT?(event.andOne?.44:.32):(event.transition?.58:.69))-.19)),end:remap(Math.max(.26,(isFT?(event.andOne?.44:.32):(event.transition?.58:.69))-.07)),kind:'assist'});
  frames.push({at:entryEnd,players:setup},{at:remap(Math.max(.28,(isFT?(event.andOne?.44:.32):(event.transition?.58:.69))-.16)),players:attack},{at:releaseAt,players:release});
  if(isFT)frames.push({at:remap(event.andOne?.59:.42),players:freeThrow});
  frames.push({at:isFT?remap(.88):rimAt,players:isFT?freeThrow:release},{at:1,players:recovery});
  return {frames,passes,ballStart,ballEnd,basket,reboundPoint,releaseAt,rimAt,freeThrowStart:remap(event.andOne?.62:.46),freeThrowEnd:remap(.89),advance,inbound,entryEnd,outletEnd,midcourtAt,label:PLAY_NAMES[t.action]};
}
