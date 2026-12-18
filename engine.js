import { choosePlay, choreograph } from './playbook.js';
import { POSITIONS, ENTRY_BY_ID, ENTRIES, TEAMS } from './data.js';

export const DRAFT_ORDER = [0,1,1,0,0,1,1,0,0,1];
export function newDraft() { return { version:3, names:['Player 1','Player 2'], picks:[], team:null, roundTeams:[] }; }
export function currentOwner(draft) { return DRAFT_ORDER[draft.picks.length] ?? null; }
export function getLineups(draft) { return [0,1].map(owner => POSITIONS.map(position => {
  const pick = draft.picks.find(p => p.owner === owner && p.position === position);
  return pick ? { ...ENTRY_BY_ID[pick.entryId], position } : null;
})); }
function openPositions(draft,entry,owner) {
  if (!entry || owner === null || draft.picks.some(p => ENTRY_BY_ID[p.entryId]?.personId === entry.personId)) return [];
  return entry.positions.filter(pos => !draft.picks.some(p => p.owner === owner && p.position === pos));
}
export function availablePositions(draft,entry) {
  const positions=openPositions(draft,entry,currentOwner(draft));
  if(!positions.length)return [];
  // On a round's first pick, reserve at least one DIFFERENT eligible player
  // from this same franchise for the opponent's remaining open positions.
  if(draft.picks.length%2===0){
    const nextOwner=DRAFT_ORDER[draft.picks.length+1];
    if(!ENTRIES.some(other=>other.team===entry.team&&other.personId!==entry.personId&&openPositions(draft,other,nextOwner).length))return [];
  }
  return positions;
}
export function makePick(draft, entryId, position) {
  const entry = ENTRY_BY_ID[entryId];
  if (!entry || entry.team !== draft.team) throw new Error('Choose a player from your assigned franchise.');
  if (!entry || !availablePositions(draft,entry).includes(position)) throw new Error('Choose an undrafted player and an open, eligible position.');
  return { ...draft, team:draft.picks.length%2===0?draft.team:null, picks:[...draft.picks,{ owner:currentOwner(draft), entryId, position }] };
}
export function revealFranchise(draft, rng=Math.random) {
  if(draft.team || currentOwner(draft)===null) return draft;
  const teams=TEAMS.filter(t=>!draft.roundTeams.includes(t.id)&&ENTRIES.some(p=>p.team===t.id&&availablePositions(draft,p).length));
  if(!teams.length) throw new Error('No eligible franchises remain.');
  const team=teams[Math.min(teams.length-1,Math.floor(rng()*teams.length))].id;
  return {...draft,team,roundTeams:[...draft.roundTeams,team]};
}
export function validateDraft(value) {
  if (!value || value.version !== 3 || !Array.isArray(value.names) || value.names.length !== 2 || value.names.some(n => typeof n !== 'string' || !n.trim() || n.length > 24) || !Array.isArray(value.picks) || value.picks.length > 10 || !Array.isArray(value.roundTeams) || new Set(value.roundTeams).size!==value.roundTeams.length || value.roundTeams.some(id=>!TEAMS.some(t=>t.id===id))) return false;
  const roundCount=Math.ceil(value.picks.length/2)+(value.picks.length%2===0&&value.team!==null?1:0);
  if(value.roundTeams.length!==roundCount||roundCount>5)return false;
  let replay = newDraft();
  try { for (const [i,p] of value.picks.entries()) {
    if (p.owner !== currentOwner(replay)) return false;
    if(i%2===0)replay={...replay,team:value.roundTeams[i/2],roundTeams:value.roundTeams.slice(0,i/2+1)};
    replay = makePick(replay,p.entryId,p.position);
  }} catch { return false; }
  if(value.picks.length%2===1&&value.team!==replay.team)return false;
  if(value.team!==null&&value.team!==value.roundTeams[Math.floor(value.picks.length/2)])return false;
  if(value.team!==null&&!ENTRIES.some(p=>p.team===value.team&&availablePositions(replay,p).length)) return false;
  return true;
}
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const emptyStat = p => ({ id:p.id, pts:0, reb:0, ast:0, stl:0, blk:0, tov:0, fgm:0, fga:0, tpm:0, tpa:0, ftm:0, fta:0, pf:0 });
const copyStats = stats => stats.map(team=>team.map(s=>({...s})));
function weighted(rng, values) {
  let r = rng() * values.reduce((a,b)=>a+b,0);
  for(let i=0;i<values.length;i++) { r-=values[i]; if(r < 0) return i; }
  return values.length-1;
}
export function periodAt(elapsed,total=2880) {
  const t = Math.max(0, Math.min(elapsed, total));
  const final = t >= total;
  const effective = final ? Math.max(0,t-.001) : t;
  const period = effective < 2880 ? Math.floor(effective/720)+1 : 5+Math.floor((effective-2880)/300);
  const start = period <= 4 ? (period-1)*720 : 2880+(period-5)*300;
  const length = period <= 4 ? 720 : 300;
  return { period, remaining:final ? 0 : Math.max(0,Math.ceil(length-(t-start))), label:period<=4?`Q${period}`:`OT${period-4}`, final };
}
export function clockText(seconds) { return `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`; }

// New matches draw fresh entropy. An explicit seed recreates an existing game
// for saved-game resume; playback speed never changes the possession outcomes.
export const SIMULATION_VERSION = 6;
export function freshGameSeed(previous) {
  let seed;
  do { seed=globalThis.crypto.getRandomValues(new Uint32Array(1))[0]; } while(seed===previous);
  return seed;
}
export function simulateGame(lineups, seed = freshGameSeed()) {
  if(!Array.isArray(lineups)||lineups.length!==2||lineups.some(t=>!Array.isArray(t)||t.length!==5||t.some((p,i)=>!p||!p.positions.includes(POSITIONS[i]))))throw new Error('Both teams need five players in legal positions.');
  if(new Set(lineups.flat().map(p=>p.personId)).size!==10)throw new Error('A player cannot appear twice.');
  const rng=seededRandom(seed),stats=lineups.map(t=>t.map(emptyStat)),initialStats=copyStats(stats);
  const score=[0,0],quarters=[[],[]],events=[],profiles=lineups.map(team=>team.map(p=>p.basketball));
  const total=(team,key)=>profiles[team].reduce((sum,p)=>sum+p[key],0);
  const expectedFG=profiles.map(team=>team.map(p=>p.fga36*((1-p.threeShare)*p.twoPct+p.threeShare*p.threePct)));
  const fgTotal=expectedFG.map(team=>team.reduce((s,n)=>s+n,0));
  const spacing=profiles.map(team=>team.reduce((s,p)=>s+Math.min(1,p.fga36*p.threeShare/5)*clamp(p.threePct/.36,.4,1.15),0)/5);
  const form=profiles.map(team=>team.map(()=>({usage:.86+rng()*.28,shooting:(rng()+rng()-1)*.035})));
  const pace=.94+rng()*.12,jumpWinner=rng()<.5?0:1;
  let elapsed=0,period=0;
  do{
    period++;
    const length=period<=4?720:300,end=elapsed+length,periodScore=[...score],teamFouls=[0,0],lateFouls=[0,0];
    let offense=period===1||period===4?jumpWinner:period<=4?1-jumpWinner:(rng()<.5?0:1),offensiveBoard=false,shotClock=24;
    while(elapsed<end){
      const defense=1-offense,remaining=end-elapsed,late=period>=4&&remaining<=120,margin=score[offense]-score[defense];
      const previous=events.at(-1),samePeriod=previous?.period===period;
      const transition=!!(samePeriod&&previous.team!==offense&&((previous.stolen&&rng()<.88)||(previous.reboundTeam===offense&&rng()<.30)));
      const putback=!!(offensiveBoard&&previous?.reboundTeam===offense&&rng()<.46);
      const intentionalFoul=late&&remaining<=38&&margin>0&&margin<=8;
      let seconds=offensiveBoard?4+rng()*9:transition?5+rng()*5:(10+rng()*9)/pace;
      if(putback)seconds=2+rng()*3;
      if(late&&margin<0&&!offensiveBoard)seconds=5+rng()*7;
      if(late&&margin>0&&!offensiveBoard)seconds=17+rng()*7;
      if(intentionalFoul)seconds=2+rng()*3;
      const duration=Math.min(remaining,shotClock,Math.max(1,Math.round(seconds)));
      const shooter=putback?previous.rebounder:weighted(rng,profiles[offense].map((p,i)=>(p.fga36+p.fta36/2+p.tov36)*form[offense][i].usage));
      const player=lineups[offense][shooter],p=profiles[offense][shooter],box=stats[offense][shooter];
      // Real three-point attempt shares remain the baseline. Spacing creates
      // a modest extra catch-and-shoot opportunity for established shooters.
      const needThree=late&&margin<=-3&&remaining<=45;
      const shooterSpacing=p.fga36*p.threeShare>=3&&p.threePct>=.32?spacing[offense]*.055:0;
      const threeChance=putback?0:p.threeShare===0?0:clamp(p.threeShare+shooterSpacing+(needThree?.20*Math.min(1,p.threeShare/.3):0),0,.90);
      const isThree=rng()<threeChance;
      let tactic=choosePlay(lineups,offense,shooter,isThree,{putback,transition},rng);
      const event={index:events.length,period,start:elapsed,end:elapsed+duration,duration,team:offense,shooter,defender:shooter,passer:null,rebounder:null,reboundTeam:null,scoreBefore:[...score],made:false,points:0,shotValue:0,ftMade:0,ftAttempt:0,freeThrows:[],tactic,transition,shotClockStart:shotClock,threeProbability:threeChance};
      const turnoverRate=p.tov36*clamp(1+(total(defense,'stl36')-6)*.045,.8,1.25)*(transition?1.1:1);
      const tripRate=p.fta36/2*clamp(total(defense,'pf36')/14,.8,1.2);
      const nonShootingRate=(p.fga36+p.tov36+tripRate)*clamp(total(defense,'pf36')/180,.055,.12);
      const outcome=intentionalFoul?3:weighted(rng,[turnoverRate,tripRate,p.fga36,nonShootingRate]);
      let keepBall=false;
      const recordMake=()=>{box.fga++;box.fgm++;box.pts+=event.shotValue;event.points+=event.shotValue;event.made=true;if(event.shotValue===3){box.tpa++;box.tpm++;}if(event.passer!==null)stats[offense][event.passer].ast++;};
      const assignAssist=()=>{if(tactic.handler!==shooter){const chance=clamp((total(offense,'ast36')-p.ast36)/Math.max(1,fgTotal[offense]-expectedFG[offense][shooter]),.15,.85);if(rng()<chance/.8)event.passer=tactic.handler;}};
      if(outcome===0){
        box.tov++;event.type='turnover';
        if(rng()<.09){box.pf++;event.offensiveFoul=true;event.text=`${player.name} is called for an offensive foul. Possession goes the other way.`;}
        else if(rng()<clamp(.66*Math.sqrt(total(defense,'stl36')/6),.4,.85)){
          event.defender=weighted(rng,profiles[defense].map(d=>d.stl36));stats[defense][event.defender].stl++;event.stolen=true;
          event.text=`${lineups[defense][event.defender].name} jumps the passing lane and steals it from ${player.name}.`;
        }else event.text=`${player.name} throws the ball out of bounds. Turnover.`;
      }else if(outcome===1||outcome===3){
        event.defender=weighted(rng,profiles[defense].map((d,i)=>d.pf36*(i===shooter?4:1)));
        stats[defense][event.defender].pf++;teamFouls[defense]++;if(remaining<=120)lateFouls[defense]++;
        const penalty=teamFouls[defense]>(period<=4?4:3)||lateFouls[defense]>1;
        event.intentionalFoul=intentionalFoul;event.bonus=outcome===3&&penalty;
        if(outcome===3&&!penalty){
          event.type='foul';keepBall=true;
          event.text=`${lineups[defense][event.defender].name} ${intentionalFoul?'intentionally fouls':'reaches in on'} ${player.name}. Side-out; ${teamFouls[defense]} team foul${teamFouls[defense]===1?'':'s'}.`;
        }else{
          const foulThree=outcome===1&&isThree&&rng()<.10;
          if(isThree&&!foulThree){tactic=choosePlay(lineups,offense,shooter,false,{putback,transition},rng);event.tactic=tactic;}
          event.type='freeThrows';event.ftAttempt=outcome===1?(foulThree?3:2):2;
          event.andOne=outcome===1&&rng()<(foulThree?.035:.17);
          if(event.andOne){event.shotValue=foulThree?3:2;assignAssist();recordMake();event.ftAttempt=1;}
          box.fta+=event.ftAttempt;
          for(let i=0;i<event.ftAttempt;i++){const made=rng()<p.ftPct;event.freeThrows.push(made);if(made)event.ftMade++;}
          event.finalFTMade=event.freeThrows.at(-1);event.points+=event.ftMade;box.ftm+=event.ftMade;box.pts+=event.ftMade;
          if(!event.andOne)event.made=event.ftMade>0;
          event.text=event.andOne?`${player.name} scores ${foulThree?'the three':'through contact'} — and one! ${event.ftMade?'Converts':'Misses'} the free throw.`:`${player.name} ${intentionalFoul?'is intentionally fouled':event.bonus?'is fouled with the defense in the bonus':`draws a ${foulThree?'three-point':'shooting'} foul`}. ${event.ftMade} of ${event.ftAttempt} at the line.`;
        }
      }else{
        event.type=tactic.shotType;event.shotValue=isThree?3:2;
        assignAssist();
        const locationEffect=isThree?(tactic.zone==='corner3'?.012:-.004):tactic.zone==='rim'?.25*(1-tactic.rimShare):-.25*tactic.rimShare;
        const contestEffect=(.48-tactic.contest)*(isThree?.13:.19);
        const fatigue=Math.min(.018,Math.max(0,elapsed-1680)/80000);
        const probability=clamp((isThree?p.threePct:p.twoPct)+locationEffect+contestEffect+(spacing[offense]-.5)*(isThree?.012:.022)+form[offense][shooter].shooting-fatigue,isThree?.10:.22,isThree?.58:.88);
        event.makeProbability=probability;
        if(rng()<probability){
          recordMake();
          const action={three:tactic.zone==='corner3'?'drains the corner three':'buries a three',dunk:'slams it home',layup:'finishes at the rim',jumper:'hits the pull-up jumper'}[event.type];
          event.text=`${player.name} ${action}.${event.passer!==null?` ${lineups[offense][event.passer].name} gets the assist.`:''}`;
        }else{
          box.fga++;if(isThree)box.tpa++;
          const blockRate=(isThree?.004:.012)+(isThree?.004:.018)*profiles[defense][shooter].blk36+(isThree?.0008:.003)*total(defense,'blk36');
          if(rng()<clamp(blockRate/(1-probability),0,.55)){
            event.defender=weighted(rng,profiles[defense].map((d,i)=>d.blk36*(i===shooter?4:1)));stats[defense][event.defender].blk++;event.blocked=true;
            event.text=`${lineups[defense][event.defender].name} ${isThree?'blocks the three':'comes over to block'} ${player.name}${isThree?'’s attempt!':' at the rim!'}`;
          }else event.text=`${player.name} misses ${isThree?'the three':event.type==='jumper'?'the midrange jumper':'at the rim'}.`;
        }
      }
      const liveMiss=event.ftAttempt>0?!event.finalFTMade:event.shotValue>0&&!event.made;
      // A buzzer-beating miss cannot create a rebound after the period ends.
      if(liveMiss&&elapsed+duration<end){
        const orb=total(offense,'orb36'),drb=total(defense,'drb36');
        const chance=clamp(orb/(orb+drb),.08,.42)*(event.ftAttempt>0?.6:1);
        const offensive=rng()<chance;event.reboundTeam=offensive?offense:defense;
        event.rebounder=weighted(rng,profiles[event.reboundTeam].map(r=>(offensive?r.orb36:r.drb36)*(isThree?Math.pow(Math.max(.3,r.threeShare),.12):1)));
        stats[event.reboundTeam][event.rebounder].reb++;keepBall=offensive;
        event.text+=` ${lineups[event.reboundTeam][event.rebounder].name} ${offensive?'keeps it alive with the offensive board':'boxes out and collects the rebound'}.`;
      }
      event.teamFouls=[...teamFouls];event.bonusTeams=teamFouls.map((n,i)=>n>=(period<=4?4:3)||lateFouls[i]>=1);
      event.motion=choreograph(event,lineups,previous,rng);
      score[offense]+=event.points;event.score=[...score];event.stats=copyStats(stats);elapsed+=duration;
      event.quarterScores=quarters.map((q,i)=>[...q,score[i]-periodScore[i]]);events.push(event);
      offensiveBoard=keepBall&&event.reboundTeam===offense;
      shotClock=keepBall?(offensiveBoard?14:Math.max(14,shotClock-duration)):24;
      if(!keepBall)offense=defense;
    }
    quarters.forEach((q,i)=>q.push(score[i]-periodScore[i]));
  }while(period<4||score[0]===score[1]);
  return {seed,version:SIMULATION_VERSION,events,initialStats,stats:copyStats(stats),score,quarters,duration:elapsed,winner:score[0]>score[1]?0:1};
}
export function snapshotAt(game, elapsed) {
  let lo=0, hi=game.events.length;
  while(lo<hi) { const mid=(lo+hi)>>>1; if(game.events[mid].end<=elapsed) lo=mid+1; else hi=mid; }
  const completed=lo-1;
  return { completed, current:game.events[lo]??null, score:completed>=0?game.events[completed].score:[0,0], stats:completed>=0?game.events[completed].stats:game.initialStats, quarters:completed>=0?game.events[completed].quarterScores:[[],[]] };
}
