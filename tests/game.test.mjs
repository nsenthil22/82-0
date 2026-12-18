import test from 'node:test';
import assert from 'node:assert/strict';
import roster from '../rosters.json' with {type:'json'};
import statsSnapshot from '../player-stats.json' with {type:'json'};
import { TEAMS,ENTRIES,ENTRY_BY_ID,POSITIONS } from '../data.js';
import { newDraft,currentOwner,getLineups,availablePositions,makePick,revealFranchise,validateDraft,seededRandom,simulateGame,snapshotAt,periodAt,clockText,DRAFT_ORDER } from '../engine.js';

function draftGame(seed=1){let draft=newDraft();const rng=seededRandom(seed);for(let n=0;n<10;n++){draft=revealFranchise(draft,rng);const pool=ENTRIES.filter(p=>p.team===draft.team&&availablePositions(draft,p).length);assert.ok(pool.length);const player=pool[Math.floor(rng()*pool.length)];const positions=availablePositions(draft,player);draft=makePick(draft,player.id,positions[Math.floor(rng()*positions.length)]);}return draft;}

test('every draftable player comes from the fetched CURRENT franchise roster; no historical entries',()=>{
  assert.equal(TEAMS.length,30);
  const source=new Map(roster.teams.flatMap(t=>t.players.map(p=>[`${p.id}-${t.id}`,p])));
  assert.equal(ENTRIES.length,source.size);
  assert.equal(new Set(ENTRIES.map(p=>p.personId)).size,ENTRIES.length);
  for(const p of ENTRIES){assert.ok(source.has(p.id));assert.equal(p.name,source.get(p.id).name);assert.ok(p.positions.length);assert.ok(p.positions.every(pos=>POSITIONS.includes(pos)));assert.ok(Number.isFinite(p.overall));for(const value of Object.values(p.skills))assert.ok(value>=0&&value<=100);}
  for(const retired of ['Michael Jordan','Kobe Bryant','Shaquille O’Neal','Larry Bird','Magic Johnson','Tim Duncan'])assert.equal(ENTRIES.some(p=>p.name===retired),false,`${retired} must not be draftable`);
});
test('snake order gives each player exactly one pick in each of five rounds',()=>{
  let d=newDraft();const actual=[];for(let n=0;n<10;n++){actual.push(currentOwner(d));d=revealFranchise(d,()=>.2);const p=ENTRIES.find(p=>p.team===d.team&&availablePositions(d,p).length);d=makePick(d,p.id,availablePositions(d,p)[0]);}
  assert.deepEqual(actual,DRAFT_ORDER);for(let r=0;r<5;r++)assert.deepEqual(actual.slice(r*2,r*2+2).sort(),[0,1]);assert.equal(currentOwner(d),null);assert.equal(validateDraft(d),true);
});
test('franchise reveal is final, restricts the pool, and survives validation',()=>{
  let d=revealFranchise(newDraft(),()=>0);const assigned=d.team;assert.equal(revealFranchise(d,()=>.99).team,assigned);assert.equal(validateDraft(d),true);
  const other=ENTRIES.find(p=>p.team!==assigned);assert.throws(()=>makePick(d,other.id,other.positions[0]),/assigned franchise/);
  assert.throws(()=>makePick(newDraft(),other.id,other.positions[0]));
});
test('duplicate players, filled positions and invalid positions are rejected',()=>{
  const center=ENTRIES.find(p=>p.positions.length===1&&p.positions[0]==='C');let d={...newDraft(),team:center.team};
  assert.throws(()=>makePick(d,center.id,'PG'));d=makePick(d,center.id,'C');
  assert.throws(()=>makePick({...d,team:center.team},center.id,'C'));
  d=revealFranchise(d,()=>.2);let p=ENTRIES.find(p=>p.team===d.team&&availablePositions(d,p).length);d=makePick(d,p.id,availablePositions(d,p)[0]);
  d=revealFranchise(d,()=>.3);p=ENTRIES.find(p=>p.team===d.team&&availablePositions(d,p).length);d=makePick(d,p.id,availablePositions(d,p)[0]);
  const another=ENTRIES.find(p=>p.positions.includes('C')&&p.personId!==center.personId);assert.throws(()=>makePick({...d,team:another.team},another.id,'C'));
});
test('500 randomized drafts always finish with two legal, distinct starting fives',()=>{
  for(let seed=0;seed<500;seed++){const d=draftGame(seed);assert.equal(validateDraft(d),true);const teams=getLineups(d);assert.equal(new Set(teams.flat().map(p=>p.personId)).size,10);teams.forEach(t=>t.forEach((p,i)=>assert.ok(p.positions.includes(POSITIONS[i]))));}
});
test('bad or outdated saved games cannot load as legal drafts',()=>{
  for(const d of [null,{}, {...newDraft(),version:1},{...newDraft(),names:['']},{...newDraft(),team:'invalid'},{...newDraft(),picks:[{owner:0,entryId:'bogus',position:'PG'}]}])assert.equal(validateDraft(d),false);
  const d=draftGame(7);d.picks[0].owner=1;assert.equal(validateDraft(d),false);
});
test('specific position profiles keep bigs out of small forward and point guards out of the frontcourt',()=>{
  const davis=ENTRIES.find(p=>p.name==='Anthony Davis'),curry=ENTRIES.find(p=>p.name==='Stephen Curry');
  assert.deepEqual(davis.positions,['PF','C']);assert.deepEqual(curry.positions,['PG']);
  assert.throws(()=>makePick({...newDraft(),team:davis.team},davis.id,'SF'));
  assert.throws(()=>makePick({...newDraft(),team:curry.team},curry.id,'C'));
});
test('regulation and overtime clocks use exactly 12 and 5 minutes',()=>{
  assert.equal(periodAt(0).remaining,720);assert.equal(periodAt(719).remaining,1);assert.equal(periodAt(720).label,'Q2');assert.equal(periodAt(720).remaining,720);assert.equal(periodAt(2880).final,true);assert.equal(periodAt(2880,3180).label,'OT1');assert.equal(periodAt(2880,3180).remaining,300);assert.equal(periodAt(3180,3480).label,'OT2');assert.equal(periodAt(3480,3480).remaining,0);assert.equal(clockText(2880/10),'4:48');
});
test('simulation is reproducible and snapshots do not reveal future points',()=>{
  const teams=getLineups(draftGame(42));const a=simulateGame(teams,101),b=simulateGame(teams,101);assert.deepEqual(a,b);
  assert.deepEqual(snapshotAt(a,0).score,[0,0]);let scoring=a.events.find(e=>e.points>0);assert.deepEqual(snapshotAt(a,scoring.end-.01).score,scoring.scoreBefore);assert.deepEqual(snapshotAt(a,scoring.end).score,scoring.score);
  assert.deepEqual(snapshotAt(a,a.duration).stats,a.stats);assert.deepEqual(snapshotAt(a,a.duration).score,a.score);
});
test('300 full simulations preserve scoring, box scores, possession timing and overtime rules',()=>{
  let overtimeGames=0;
  for(let seed=0;seed<300;seed++){
    const game=simulateGame(getLineups(draftGame(seed)),seed);
    assert.ok(game.duration>=2880);assert.equal((game.duration-2880)%300,0);assert.notEqual(...game.score);assert.equal(game.events[0].start,0);assert.equal(game.events.at(-1).end,game.duration);
    if(game.duration>2880){overtimeGames++;const regulation=game.events.filter(e=>e.end<=2880).at(-1);assert.equal(regulation.score[0],regulation.score[1]);}
    for(let i=0;i<game.events.length;i++){const e=game.events[i];if(i)assert.equal(e.start,game.events[i-1].end);assert.ok(e.duration>0&&e.duration<=24);assert.equal(e.score[e.team]-e.scoreBefore[e.team],e.points);assert.equal(e.score[1-e.team],e.scoreBefore[1-e.team]);if(e.passer!==null)assert.notEqual(e.passer,e.shooter);}
    for(let t=0;t<2;t++){assert.equal(game.stats[t].reduce((a,s)=>a+s.pts,0),game.score[t]);assert.equal(game.quarters[t].reduce((a,b)=>a+b,0),game.score[t]);for(const s of game.stats[t]){assert.equal(s.pts,2*s.fgm+s.tpm+s.ftm);assert.ok(s.fgm<=s.fga);assert.ok(s.tpm<=s.tpa);assert.ok(s.tpm<=s.fgm);assert.ok(s.ftm<=s.fta);assert.ok(s.ast<=game.stats[t].reduce((a,b)=>a+b.fgm,0)-s.fgm);}}
  }
  assert.ok(overtimeGames>0,'Exercise overtime with real tied regulation games');
});
test('incomplete lineups cannot start a simulation',()=>{
  assert.throws(()=>simulateGame(getLineups(newDraft()),1));const teams=getLineups(draftGame());teams[1][0]=teams[0][0];assert.throws(()=>simulateGame(teams,1));
});

test('current-player statistical profiles are finite, bounded and honestly identify estimates',()=>{
  const rosterSeasonYears = new Set(roster.teams.map(team => Number(team.season.slice(0,4)) + 1));
  assert.deepEqual(rosterSeasonYears, new Set([statsSnapshot.latestSeason]));
  assert.equal(statsSnapshot.rosterCount, ENTRIES.length);
  assert.deepEqual(new Set(Object.keys(statsSnapshot.players)), new Set(ENTRIES.map(p => p.personId)));
  let observed=0;
  for(const p of ENTRIES){
    const b=p.basketball;
    for(const key of ['fga36','fta36','tov36','ast36','orb36','drb36','stl36','blk36','pf36'])assert.ok(Number.isFinite(b[key])&&b[key]>=0,`${p.name}: ${key}`);
    for(const key of ['twoPct','threePct','ftPct','threeShare'])assert.ok(Number.isFinite(b[key])&&b[key]>=0&&b[key]<=1,`${p.name}: ${key}`);
    assert.equal(b.estimated,!p.seasonStats||!!p.seasonStats.unavailable);
    if(!b.estimated){observed++;const s=p.seasonStats;assert.ok(s.games>0&&s.minutes>0);assert.equal(s.pts,2*s.fgm+s.tpm+s.ftm);}
  }
  assert.equal(observed, statsSnapshot.coverage);
  assert.ok(observed>ENTRIES.length*.75);
});
test('fresh games vary while real player volume, shot mix and shooting percentages guide outcomes',()=>{
  const names=[['Stephen Curry','Anthony Edwards','LeBron James','Giannis Antetokounmpo','Rudy Gobert'],['Jalen Brunson','Devin Booker','Kevin Durant','Anthony Davis','Nikola Jokic']];
  const teams=names.map(t=>t.map(name=>ENTRIES.find(p=>p.name===name)));
  const a=simulateGame(teams),b=simulateGame(teams);assert.notEqual(a.seed,b.seed);assert.notDeepEqual(a.events,b.events);
  const totals=teams.map(t=>t.map(()=>({fga:0,fgm:0,tpa:0,tpm:0,ast:0}))),scores=new Set();
  for(let seed=0;seed<80;seed++){
    const game=simulateGame(teams,seed);scores.add(game.score.join(':'));
    game.stats.forEach((t,i)=>t.forEach((p,j)=>{for(const k of Object.keys(totals[i][j]))totals[i][j][k]+=p[k];}));
  }
  const curry=totals[0][0],gobert=totals[0][4],jokic=totals[1][4];
  assert.ok(scores.size>40,'Identical lineups must have varied possible scores');
  assert.ok(curry.fga>gobert.fga*1.8,'A high-volume scorer takes more shots than a low-usage finisher');
  assert.ok(curry.tpa/curry.fga>.5,'Curry takes most attempts from three');
  assert.ok(gobert.tpa/gobert.fga<.04,'A non-perimeter big rarely shoots threes');
  assert.ok(Math.abs(curry.tpm/curry.tpa-teams[0][0].seasonStats.tpm/teams[0][0].seasonStats.tpa)<.06,'Aggregate accuracy reflects the observed percentage');
  assert.ok(jokic.ast>gobert.ast*2,'Playmakers create more assisted baskets');
});
