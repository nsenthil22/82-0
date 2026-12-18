import { Announcer, ANNOUNCER_STYLES } from './announcer.js';
import { ENTRIES, ENTRY_BY_ID, TEAMS, TEAM_BY_ID, POSITIONS, POSITION_NAMES, ROSTER_DATE, SEASON, ARCHIVE_NOTE, STATS_VERSION, STATS_SEASON } from './data.js';
import { newDraft, currentOwner, getLineups, availablePositions, makePick, revealFranchise, validateDraft, simulateGame, snapshotAt, clockText, periodAt, DRAFT_ORDER, SIMULATION_VERSION, freshGameSeed } from './engine.js';
import { Court } from './court.js';
import { ArenaCrowd } from './crowd-audio.js';

const root=document.querySelector('#app'),modal=document.querySelector('#modal');
const KEY='82-0-current-v3';
const announcer=new Announcer();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-11v1"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',shuffle:'<path d="m17 3 4 4-4 4m0 2 4 4-4 4M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 4-2 5-4m3-4c1-1 2-2 4-2h3"/>',play:'<path d="m8 4 12 8-12 8z"/>',pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',reset:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',sound:'<path d="m11 4-6 5H2v6h3l6 5V4zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',mute:'<path d="m11 4-6 5H2v6h3l6 5V4zm5 5 6 6m0-6-6 6"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',check:'<path d="m5 12 4 4L19 6"/>'})[name]??''}</svg>`;
const ball=cls=>`<svg class="${cls}" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="50" cy="50" r="46"/><path d="M4 50h92M50 4v92M16 20c37 9 58 34 65 64M20 84c8-36 31-58 63-67"/></svg>`;
const jersey='<svg class="jersey" viewBox="0 0 88 98" fill="currentColor" aria-hidden="true"><path d="m21 1-16 9 5 28 9-3-5 61h60l-5-61 9 3 5-28L67 1 55 9H33z"/><path d="m30 0 6 12h16l6-12" fill="#20281a"/></svg>';
let saved;try{saved=JSON.parse(localStorage.getItem(KEY));}catch{}
announcer.setStyle(saved?.announcer?.style??'breen');announcer.enabled=saved?.announcer?.enabled!==false;
let draft=validateDraft(saved?.draft)?saved.draft:newDraft();
let selection=null,position=null,filter='ALL',query='',view='draft',game=null,court=null,elapsed=0,speed=10,playing=false,started=false,sound=saved?.audio?.crowd!==false,boxTeam=0,lastFrame=0,lastEvent=-2,saveAt=0,toastTimer,frame=0,revealing=false,audioContext=null;
let voiceStarting=false,playRequest=0;
const crowd=new ArenaCrowd({volume:saved?.audio?.crowdVolume??.45,muted:!sound,duckLevel:.4});
let previewCrowd=false,previewEvent=0,crowdFinishTimer=null;
const previewCrowdGame={};
announcer.onvoice=talking=>crowd.setDucked(talking);
announcer.onpreview=stage=>{
  if(stage==='unlock'){if(sound)void crowd.unlock();return;}
  if(stage==='stop'){if(previewCrowd){previewCrowd=false;void crowd.stop();}return;}
  if(stage==='start'){previewCrowd=true;if(sound)void crowd.start();return;}
  if(!sound||!previewCrowd)return;
  if(stage==='highlight'||stage==='clutch'){
    const end=stage==='clutch'?2870:180;
    crowd.react({index:++previewEvent,end,period:stage==='clutch'?4:1,points:3,shotValue:3,made:true,score:stage==='clutch'?[101,100]:[18,16],type:'jumper'}, {game:previewCrowdGame,elapsed:end});
  }
};
announcer.onchange=updateVoiceControls;
let restored=saved?.arena;
if(draft.picks.length===10&&restored&&Number.isInteger(restored.seed)&&Number.isFinite(restored.elapsed)&&restored.elapsed>=0){
  try{const compatible=restored.version===SIMULATION_VERSION&&restored.statsVersion===STATS_VERSION;game=simulateGame(getLineups(draft),compatible?restored.seed:freshGameSeed(restored.seed));elapsed=compatible?Math.min(restored.elapsed,game.duration):0;speed=[1,5,10,20,100].includes(restored.speed)?restored.speed:10;started=compatible&&!!restored.started;view=restored.view==='arena'?'arena':'draft';}catch{game=null;}
}
function save(){try{localStorage.setItem(KEY,JSON.stringify({draft,announcer:{style:announcer.styleId,enabled:announcer.enabled},audio:{crowd:sound,crowdVolume:crowd.volume},arena:game?{seed:game.seed,version:SIMULATION_VERSION,statsVersion:STATS_VERSION,elapsed,speed,started,view}:null}));}catch{notify('Browser storage is unavailable. Keep this tab open to preserve your game.');}}
function notify(message){const t=document.querySelector('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3100);}
function average(owner){const players=getLineups(draft)[owner].filter(Boolean);return players.length?Math.round(players.reduce((s,p)=>s+p.overall,0)/players.length):'—';}
function header(){return `<header class="topbar"><a class="brand" href="/" aria-label="82–0 home">${ball('brand-icon')}<span class="wordmark">82–0</span><span class="brand-sub">PLAY THE<br>IMPOSSIBLE.</span></a><nav class="nav" aria-label="Game navigation"><button data-action="draft" class="${view==='draft'?'active':''}">DRAFT ROOM</button><button data-action="arena" ${draft.picks.length<10?'disabled':''} class="${view==='arena'?'active':''}">LIVE ARENA</button><button data-action="rules">HOW TO PLAY</button></nav><div class="local-pill">${icon('users')} LOCAL 2-PLAYER <span class="status-dot"></span></div></header>`;}
function footer(){return `<footer class="footer"><span>82–0 &nbsp; / &nbsp; EARN EVERY WIN.</span><span>${ENTRIES.length} current players · ${TEAMS.length} franchises · Roster snapshot ${ROSTER_DATE}</span><span><button data-action="data">Roster & stats</button> &nbsp; · &nbsp; <button data-action="audio-credits">Audio credits</button> &nbsp; · &nbsp; Fan-made basketball</span></footer>`;}
function rosterPanel(owner){const lineup=getLineups(draft)[owner],n=lineup.filter(Boolean).length;return `<section class="roster-panel ${owner===1?'purple':''} ${currentOwner(draft)===owner?'active':''}" aria-label="${esc(draft.names[owner])} lineup"><div class="roster-heading"><span class="team-symbol">${owner===0?'I':'II'}</span><div class="roster-name"><input aria-label="Player ${owner+1} name" data-name="${owner}" maxlength="24" value="${esc(draft.names[owner])}"><small>${owner===0?'THE HOME TEAM':'THE AWAY TEAM'}</small></div><div class="roster-count">${n}<span> / 5</span></div></div>${POSITIONS.map((pos,i)=>`<div class="roster-slot"><span class="slot-position">${pos}</span>${lineup[i]?`<span class="slot-name">${esc(lineup[i].name)}<small>${esc(TEAM_BY_ID[lineup[i].team].abbr)} · ${esc(lineup[i].archetype)}</small></span><span class="slot-rating">${lineup[i].overall}</span>`:`<span class="slot-empty">${POSITION_NAMES[pos]}</span><span class="slot-plus">+</span>`}</div>`).join('')}</section>`;}
function progress(){return `<div class="draft-progress"><div class="on-clock"><div class="turn-icon">${draft.picks.length===10?'✓':currentOwner(draft)+1}</div><div class="turn-label">${draft.picks.length===10?'The matchup is set':`${esc(draft.names[currentOwner(draft)])}, you’re on the clock`}<small>${draft.picks.length===10?'TEN PICKS. ONE WINNER.':`ROUND ${Math.floor(draft.picks.length/2)+1} OF 5 · ${draft.team?'MAKE YOUR PICK':'REVEAL YOUR FRANCHISE'}`}</small></div></div><div class="rounds" aria-label="Draft progress">${Array.from({length:5},(_,i)=>`<div class="round ${Math.floor(draft.picks.length/2)===i?'active':''}"><span>0${i+1}</span><div><span class="round-name">${draft.roundTeams[i]?esc(TEAM_BY_ID[draft.roundTeams[i]].abbr):'ROUND'}</span><div class="round-dots">${[0,1].map(k=>`<i class="${i*2+k<draft.picks.length?'done':''} ${DRAFT_ORDER[i*2+k]===1?'p2':''}"></i>`).join('')}</div></div></div>`).join('')}</div><span class="draft-counter"><strong>${String(draft.picks.length).padStart(2,'0')}</strong> / 10 PICKS</span></div>`;}
function steps(){return `<div class="steps"><span class="step ${!draft.team?'active':''}"><b>${draft.team?'✓':'1'}</b>REVEAL FRANCHISE</span><i class="step-line"></i><span class="step ${draft.team&&!selection?'active':''}"><b>${selection?'✓':'2'}</b>PICK A PLAYER</span><i class="step-line"></i><span class="step ${selection?'active':''}"><b>3</b>CHOOSE POSITION</span></div>`;}
function mystery(){return `${steps()}<div class="mystery"><div class="mystery-mark">?</div><h3>One franchise. Two picks.</h3><p>One NBA franchise for the whole round.<br>Both players pick from its current roster.</p><button class="primary" data-action="reveal">${icon('shuffle')} REVEAL ROUND FRANCHISE ${icon('arrow')}</button><div class="franchise-strip" aria-hidden="true">${['BOS','LAL','GS','CHI','NY','+25'].map(t=>`<span>${t}</span>`).join('')}</div></div><div class="hint">${icon('info')}<span><strong>Make every pick count.</strong> Five rounds, five different franchises. Both players draft from the same team each round, in snake order.</span></div>`;}
function filteredPool(){return ENTRIES.filter(p=>p.team===draft.team&&(filter==='ALL'||p.positions.includes(filter))&&p.name.toLowerCase().includes(query.toLowerCase()));}
function cards(){const pool=filteredPool();return pool.length?pool.map(p=>{
  const available=availablePositions(draft,p),used=draft.picks.some(pick=>ENTRY_BY_ID[pick.entryId].personId===p.personId),parts=p.name.split(' '),first=parts.shift();
  return `<button class="player-card ${selection===p.id?'selected':''}" data-action="select" data-player="${p.id}" ${!available.length?'disabled':''} aria-pressed="${selection===p.id}" aria-label="${esc(p.name)}, ${p.overall} overall, ${p.positions.join(' or ')}${!available.length?used?', already drafted':', positions filled':''}"><span class="card-rating">${p.overall}<small>OVR</small></span><span class="card-position">${p.positions.join(' / ')}</span><span class="card-person">${jersey}<span class="card-number">${esc(p.number||'—')}</span>${p.headshot?`<img src="${esc(p.headshot)}" alt="" loading="lazy" decoding="async">`:''}</span><span class="card-bottom"><span class="card-name"><span class="first-name">${esc(first)}</span>${esc(parts.join(' '))}</span><span class="card-archetype">${esc(p.archetype)}</span>${!available.length?`<span class="card-unavailable">${used?'ALREADY DRAFTED':'POSITIONS FILLED'}</span>`:''}</span>${selection===p.id?'<span class="card-check">✓</span>':''}</button>`;
}).join(''):'<div class="empty-pool">No players match this filter.<br>Try another position or clear your search.</div>';}
function poolCount(){const pool=filteredPool();return `<span>${pool.filter(p=>availablePositions(draft,p).length).length} available</span> of ${pool.length} players · choose one` ;}
function playerStatDetails(player){
  const s=player.seasonStats;
  if(!s||s.unavailable)return `<div class="player-stat-detail"><strong>${esc(player.name)} · Estimated tendencies</strong><p>No recent NBA regular-season totals available. Shot volume and percentages use position and skill estimates.</p></div>`;
  const pct=(made,attempts)=>attempts?`${(made/attempts*100).toFixed(1)}%`:'—';
  const perGame=total=>(total/s.games).toFixed(1);
  const numbers=[
    [perGame(s.pts),'PTS/G'],[perGame(s.orb+s.drb),'REB/G'],[perGame(s.ast),'AST/G'],
    [perGame(s.fga),'FGA/G'],[perGame(s.tpa),'3PA/G'],
    [pct(s.fgm-s.tpm,s.fga-s.tpa),'2P'],[pct(s.tpm,s.tpa),'3P'],[pct(s.ftm,s.fta),'FT'],
  ];
  const fallback=s.season===STATS_SEASON?'':' · Prior-season stats';
  return `<div class="player-stat-detail"><strong>${esc(player.name)} · ${esc(s.seasonLabel)} NBA regular season${fallback}</strong><div class="stat-chips">${numbers.map(([value,label])=>`<span><b>${value}</b> ${label}</span>`).join('')}</div><p>${s.games} games · <a href="${esc(s.source)}" target="_blank" rel="noopener noreferrer">ESPN stats ↗</a> · The simulation adjusts for sample size and your lineup.</p></div>`;
}
function pickBar(){const p=ENTRY_BY_ID[selection];return `${p?playerStatDetails(p):''}<div class="pick-bar"><div class="pick-info"><small>${p?'ASSIGN AN OPEN POSITION':'YOUR NEXT MOVE'}</small><strong>${p?esc(p.name):'Select your player'}</strong></div><div class="position-choices" role="group" aria-label="Assign a position">${POSITIONS.map(pos=>`<button class="position-choice ${position===pos?'selected':''}" data-action="position" data-position="${pos}" aria-label="Assign ${POSITION_NAMES[pos]}" aria-pressed="${position===pos}" ${!p||!availablePositions(draft,p).includes(pos)?'disabled':''}>${pos}</button>`).join('')}</div><button class="primary" data-action="lock" ${!p||!position?'disabled':''}>LOCK IN PICK ${icon('arrow')}</button></div>`;}
function pool(){const team=TEAM_BY_ID[draft.team];return `${steps()}<div class="franchise-banner spin-in"><div class="team-crest"><span class="crest-letters">${team.abbr}</span>${team.logo?`<img src="${esc(team.logo)}" alt="">`:''}</div><div><small>ROUND ${Math.floor(draft.picks.length/2)+1} · SHARED FRANCHISE</small><h3>${esc(team.city)} ${esc(team.name)}</h3><p>Both players pick here · ${SEASON}</p></div><div class="franchise-count">${ENTRIES.filter(p=>p.team===draft.team).length}<small>PLAYERS</small></div></div><div class="pool-tools"><div class="filters" role="group" aria-label="Filter players by position">${['ALL',...POSITIONS].map(pos=>`<button class="filter ${filter===pos?'active':''}" data-action="filter" data-filter="${pos}" aria-pressed="${filter===pos}">${pos==='ALL'?'All':pos}</button>`).join('')}</div><label class="search">${icon('search')}<input type="search" id="player-search" placeholder="Find a player…" aria-label="Find a player" value="${esc(query)}"></label></div><p class="pool-count">${poolCount()}</p><div class="player-grid">${cards()}</div>${pickBar()}<div class="hint">${icon('info')}<span>Choose one of the player’s listed positions. Filled positions and ineligible slots are locked.</span></div>`;}
function completion(){return `<div class="completion"><div class="eyebrow"><span class="status-dot"></span> DRAFT COMPLETE</div><h2>TWO SQUADS.<br><span>ONE STATEMENT.</span></h2><p>Your starting fives are locked.<br>It’s time to find out who built the better team.</p><div class="matchup-ratings"><div><strong>${average(0)}</strong><small>${esc(draft.names[0])} · AVG OVR</small></div><span>VS</span><div class="p2"><strong>${average(1)}</strong><small>${esc(draft.names[1])} · AVG OVR</small></div></div><button class="primary" data-action="arena">${icon('play')} ${game?'RETURN TO THE ARENA':'TAKE IT TO THE COURT'} ${icon('arrow')}</button><p class="understated">48 minutes of basketball. 10× speed. About 4:48 to settle the score.</p></div>`;}
function renderDraft(){stopAnimation();view='draft';root.innerHTML=`${header()}<main class="shell" style="--team:${currentOwner(draft)===1?'var(--purple)':'var(--lime)'}"><section class="hero"><div><div class="eyebrow"><span class="status-dot"></span> 30 FRANCHISES. TWO RIVALS. ONE WINNER.</div><h1>BUILD YOUR<br><span>UNBEATABLE FIVE.</span></h1><p>A little luck. A lot of basketball knowledge.<br>Draft today’s players. Settle it on the court.</p></div><div class="hero-art" aria-hidden="true">${ball('ball')}<span class="art-spark">✳</span><span class="art-tag">THE PERFECT SEASON STARTS HERE</span></div></section>${progress()}<div class="draft-layout"><section class="draft-main"><div class="section-label"><h2>${draft.picks.length===10?'YOUR MATCHUP':'THE DRAFT ROOM'}</h2><small>LOCAL MULTIPLAYER</small></div>${draft.picks.length===10?completion():draft.team?pool():mystery()}</section><aside class="roster-aside"><div class="section-label"><h2>THE STARTING FIVES</h2><small>CLICK A NAME TO EDIT</small></div><div class="roster-panels">${rosterPanel(0)}${rosterPanel(1)}</div><div class="roster-note"><span>TEAM AVERAGE</span><span>${average(0)} OVR &nbsp; / &nbsp; ${average(1)} OVR</span></div><p class="draft-fact"><strong>Five rounds. No passengers.</strong><br>Fill every position. No duplicate players.<br>Snake order: 1 → 2 → 2 → 1 → 1 → 2 → 2 → 1 → 1 → 2.</p><div style="display:flex;justify-content:space-between;gap:10px">${draft.picks.length&&!game?'<button class="text-button" data-action="undo">Undo last pick</button>':'<span></span>'}<button class="text-button" data-action="new">New draft</button></div></aside></div>${footer()}</main>`;save();}
function updatePool(){const grid=document.querySelector('.player-grid');if(!grid)return;grid.innerHTML=cards();document.querySelector('.pool-count').innerHTML=poolCount();}
function showRules(){showModal(`<h2>YOUR FIVE. YOUR CALL.</h2><ol><li><strong>Two players, one screen.</strong> Rename your teams by clicking the names in the lineup panels. You each make five picks; first pick alternates each round.</li><li><strong>Reveal your franchise.</strong> The game reveals one current NBA franchise for the round. Both players draft one available player from that same roster. A new franchise appears next round: five different franchises total.</li><li><strong>Put them in position.</strong> Fill PG, SG, SF, PF and C. Each card shows its eligible positions. Specific player profiles take priority; remaining players use the roster’s guard, forward or center group. No player can be drafted twice.</li><li><strong>Settle it on the court.</strong> Four 12-minute quarters at 10× speed take about 4 minutes 48 seconds. Choose 100× to finish regulation in about 29 seconds. Ties go to five-minute overtime periods until there’s a winner.</li></ol><p class="fine-print">Possessions include screens, cuts, drive-and-kick passes, fast breaks, defensive contests and box-outs. Team fouls, bonus free throws and and-one baskets are tracked. Offensive rebounds reset the shot clock to 14. Spoken commentary is available at 1×. Choose Michael, Fenrir or Puck: three distinct neural voices with original broadcast delivery. Preview them instantly in the arena. Live commentary downloads a speech model once and generates audio on your device. These are AI voices, not recordings of NBA announcers. Your five starters play the entire game, without substitutions or foul-outs. NBA season stats drive shot volume, two- and three-point attempts, accuracy and other tendencies. Matchups, spacing and chance affect each game. Rematch keeps your lineups and generates fresh outcomes; reloading resumes your existing game. Backgrounding the tab pauses the game.</p><div class="modal-actions"><button class="primary" data-action="close">LET’S PLAY ${icon('arrow')}</button></div>`);}
function showModal(html){if(playing)pause();modal.innerHTML=html;if(!modal.open)modal.showModal();}
function showData(){showModal(`<h2>TODAY’S PLAYER POOL.</h2>
  <p><strong>${ENTRIES.length} players. All ${TEAMS.length} franchises.</strong> The ${esc(SEASON)} roster uses ESPN player details and official NBA team rosters as of ${esc(ROSTER_DATE)}.</p>
  <p style="margin-top:12px">Each card lists the positions you can draft that player into. Players with a specific position profile use those positions. Other players use ESPN’s position group.</p>
  <p class="fine-print">${esc(ARCHIVE_NOTE)}</p>
  <p class="fine-print">Select a player to see their source season and stats. Players traded during the season keep their totals across teams.</p>
  <p class="fine-print">Player portraits and team logos come from ESPN. 82–0 is a fan-made game unaffiliated with the NBA or ESPN.</p>
  <p class="fine-print"><a href="https://www.nba.com/teams" target="_blank" rel="noopener noreferrer">NBA team rosters ↗</a> · <a href="https://www.espn.com/nba/stats" target="_blank" rel="noopener noreferrer">ESPN player stats ↗</a></p>
  <div class="modal-actions"><button class="primary" data-action="close">GOT IT</button></div>`);}
function showAudioCredits(){showModal(`<h2>THE SOUND OF THE ARENA.</h2>${ArenaCrowd.credits.map(c=>`<p class="fine-print"><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a> by ${esc(c.author)} · <a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.license)}</a><br>${esc(c.changes)}</p>`).join('')}<p class="fine-print">Original AI play-by-play voices: Kokoro. Expressive analyst performances: Qwen3-TTS, Ryan speaker. Both models are Apache-2.0. No real announcer's voice was cloned.</p><div class="modal-actions"><button class="primary" data-action="close">GOT IT</button></div>`);}
function newGame(){showModal(`<h2>RESTART THE DRAFT?</h2><p>This will clear both lineups and the current matchup. You’ll get five fresh shared franchises and can draft and play again.</p><div class="modal-actions"><button class="secondary" data-action="close">Keep playing</button><button class="primary" data-action="confirm-new">RESTART & REDRAFT ${icon('arrow')}</button></div>`);}

document.addEventListener('load',event=>{if(event.target.tagName==='IMG')event.target.parentElement.classList.add('has-image');},true);
document.addEventListener('error',event=>{if(event.target.tagName==='IMG'){event.target.style.display='none';event.target.parentElement.classList.remove('has-image');}},true);
document.addEventListener('change',event=>{if(event.target.matches('[data-name]')){const owner=Number(event.target.dataset.name);draft.names[owner]=event.target.value.trim().slice(0,24)||`Player ${owner+1}`;save();renderDraft();}});
document.addEventListener('input',event=>{if(event.target.id==='player-search'){query=event.target.value;updatePool();}});
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');if(!button||button.disabled)return;
  const action=button.dataset.action;
  if(action==='rules')showRules();
  else if(action==='data')showData();
  else if(action==='close')modal.close();
  else if(action==='audio-credits')showAudioCredits();
  else if(action==='new')newGame();
  else if(action==='confirm-new'){stopAnimation();draft=newDraft();selection=position=null;filter='ALL';query='';game=null;elapsed=0;started=false;modal.close();renderDraft();window.scrollTo({top:0,behavior:'smooth'});}
  else if(action==='draft'){if(playing)pause();renderDraft();}
  else if(action==='reveal'){
    if(revealing||draft.team)return;revealing=true;draft=revealFranchise(draft);save();button.disabled=true;button.textContent='DRAWING YOUR FRANCHISE…';
    setTimeout(()=>{revealing=false;selection=position=null;filter='ALL';query='';renderDraft();notify(`${TEAM_BY_ID[draft.team].city} ${TEAM_BY_ID[draft.team].name}. Make your pick.`);},420);
  }else if(action==='filter'){filter=button.dataset.filter;document.querySelectorAll('.filter').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter));});updatePool();}
  else if(action==='select'){
    const y=document.querySelector('.player-grid').scrollTop;selection=button.dataset.player;position=null;renderDraft();document.querySelector('.player-grid').scrollTop=y;document.querySelector(`[data-player="${selection}"]`)?.focus({preventScroll:true});
  }else if(action==='position'){
    position=button.dataset.position;document.querySelectorAll('.position-choice').forEach(b=>{b.classList.toggle('selected',b.dataset.position===position);b.setAttribute('aria-pressed',String(b.dataset.position===position));});document.querySelector('[data-action="lock"]').disabled=false;
  }else if(action==='lock'){
    try{const name=ENTRY_BY_ID[selection].name;draft=makePick(draft,selection,position);selection=position=null;filter='ALL';query='';save();renderDraft();notify(draft.picks.length===10?'Both lineups are locked. The arena is ready.':`${name} locked in. ${draft.names[currentOwner(draft)]}${draft.team?' picks from '+TEAM_BY_ID[draft.team].name:' reveals the next franchise'}.`);document.querySelector('.draft-progress').scrollIntoView({behavior:'smooth',block:'start'});}catch(error){notify(error.message);}
  }else if(action==='undo'&&!game){const picks=[...draft.picks],last=picks.pop();if(last){draft={...draft,picks,team:ENTRY_BY_ID[last.entryId].team,roundTeams:draft.roundTeams.slice(0,Math.floor(picks.length/2)+1)};selection=last.entryId;position=last.position;filter='ALL';query='';renderDraft();notify('Last pick reopened. Your franchise stays the same.');}}
  else if(action==='arena'&&draft.picks.length===10){if(!game){game=simulateGame(getLineups(draft));elapsed=0;started=false;speed=10;}renderArena();window.scrollTo({top:0,behavior:'smooth'});}
  else if(action==='toggle-play')(playing||voiceStarting)?pause():play();
  else if(action==='speed'){const resume=playing||voiceStarting;if(resume)pause();else announcer.stop();speed=Number(button.dataset.speed);document.querySelectorAll('[data-action="speed"]').forEach(b=>{b.classList.toggle('active',Number(b.dataset.speed)===speed);b.setAttribute('aria-pressed',String(Number(b.dataset.speed)===speed));});save();updateBroadcast(true);if(resume)play();}
  else if(action==='announcer'){const resume=playing||voiceStarting;if(resume)pause();announcer.enabled=!announcer.enabled;if(!announcer.enabled)announcer.stop();save();updateControls();if(resume)play();}
  else if(action==='announcer-style'){if(playing||voiceStarting)pause();announcer.setStyle(button.dataset.style);save();document.querySelectorAll('[data-action="announcer-style"]').forEach(b=>{b.classList.toggle('selected',b.dataset.style===announcer.styleId);b.setAttribute('aria-pressed',String(b.dataset.style===announcer.styleId));});announcer.preview();}
  else if(action==='preview-announcer'){if(playing||voiceStarting)pause();announcer.preview();}
  else if(action==='load-voices'){announcer.prepare(game,elapsed,getLineups(draft),draft.names).catch(()=>{});}
  else if(action==='sound'){sound=!sound;crowd.setMuted(!sound);if(sound){if(crowd.volume===0)crowd.setVolume(.45);if(playing||previewCrowd)void crowd.start();}updateSound();save();}
  else if(action==='box-team'){boxTeam=Number(button.dataset.team);updateBox(snapshotAt(game,elapsed));}
  else if(action==='rematch'){stopAnimation();game=simulateGame(getLineups(draft),freshGameSeed(game?.seed));elapsed=0;started=false;lastEvent=-2;renderArena();notify('Fresh matchup generated. Same lineups, new chances.');}
});
modal.addEventListener('click',event=>{if(event.target===modal){const r=modal.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)modal.close();}});
document.addEventListener('keydown',event=>{if(event.code==='Space'&&view==='arena'&&!modal.open&&!['INPUT','BUTTON','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){event.preventDefault();(playing||voiceStarting)?pause():play();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(playing||voiceStarting)pause();else announcer.stop();}});
window.addEventListener('pagehide',()=>{announcer.stop();crowd.stop();save();});
root.addEventListener('input',event=>{
  if(event.target.id!=='crowd-volume')return;
  crowd.setVolume(Number(event.target.value)/100);sound=crowd.volume>0;crowd.setMuted(!sound);
  if(sound&&(playing||previewCrowd))void crowd.start();
  updateSound();save();
});

function stopAnimation(){playRequest++;voiceStarting=false;announcer.stop();crowd.stop();clearTimeout(crowdFinishTimer);playing=false;cancelAnimationFrame(frame);if(court){court.destroy();court=null;}}
function announcerPanel(){return `<section class="announcer-panel" aria-label="Announcer voices"><div class="announcer-heading"><span>CONTINUOUS BROADCAST · 1× SPEED</span><button class="control-button" data-action="preview-announcer" ${!announcer.available?'disabled':''}>${icon('play')} Preview voice</button></div><div class="announcer-options" role="group" aria-label="Announcer voice">${ANNOUNCER_STYLES.map(p=>`<button data-action="announcer-style" data-style="${p.id}" class="announcer-option ${announcer.styleId===p.id?'selected':''}" aria-pressed="${announcer.styleId===p.id}"><strong>${p.name}</strong><small>${p.description}</small></button>`).join('')}</div><div class="voice-loading"><span id="voice-status" role="status" aria-live="polite">${esc(announcer.status)}</span><button class="control-button" data-action="load-voices" id="load-voices">Load live commentary</button></div><div class="arena-mix"><label for="crowd-volume">ARENA CROWD</label><input type="range" id="crowd-volume" min="0" max="100" step="5" value="${Math.round(crowd.volume*100)}" aria-label="Crowd volume"><output id="crowd-volume-value" for="crowd-volume">${sound?`${Math.round(crowd.volume*100)}%`:'Muted'}</output></div><p>A full booth throughout every possession. Ryan calls the shots, reacts to makes and misses, and fills the action with animated analysis. Your selected voice adds player names and stats. Cheers rise with the action; close finishes get the biggest reactions. Original AI voices.</p><p>Live player names and stats use a voice model downloaded once (about 92 MB). The new emotional calls and crowd are included in the game.</p></section>`;}
function updateVoiceControls(){
  const status=document.querySelector('#voice-status');if(status)status.textContent=announcer.status;
  const load=document.querySelector('#load-voices');if(load){load.hidden=announcer.voice.state==='ready';load.disabled=!announcer.available||announcer.voice.state==='loading';load.textContent=announcer.voice.state==='loading'?'Loading…':announcer.voice.state==='error'?'Retry voice download':'Load live commentary';}
  const voiceButton=document.querySelector('#announcer-control');if(voiceButton){voiceButton.disabled=!announcer.available;voiceButton.classList.toggle('active',announcer.enabled&&speed===1);voiceButton.setAttribute('aria-pressed',String(announcer.enabled));voiceButton.textContent=!announcer.available?'Voice unavailable':!announcer.enabled?'Announcer off':announcer.voice.state==='error'?'Voice download needed':speed===1?'Neural announcer on':'Announcer · 1×';}
}
function renderArena(){
  stopAnimation();view='arena';lastEvent=-2;
  root.innerHTML=`${header()}<main class="shell"><div class="arena-header"><div><div class="eyebrow">THE DRAFT IS OVER. THE DEBATE ISN’T.</div><h1>WELCOME TO THE ARENA.</h1></div><div class="arena-actions"><span class="live-pill" id="live-state"><span class="status-dot"></span> READY FOR TIPOFF</span><button class="secondary restart-draft" data-action="new">${icon('reset')} RESTART DRAFT</button></div></div><div id="final-result"></div><div class="arena-layout"><section><div class="broadcast"><div class="scoreboard"><div class="score-team"><div class="score-name">${esc(draft.names[0])}<small>HOME · ${average(0)} OVR</small></div><strong id="score-0">0</strong></div><div class="score-time"><span id="period-label">Q1</span><b id="game-clock">12:00</b><small id="speed-indicator">10× SPEED</small></div><div class="score-team away"><div class="score-name">${esc(draft.names[1])}<small>AWAY · ${average(1)} OVR</small></div><strong id="score-1">0</strong></div></div><div class="court-wrap"><canvas id="court" aria-label="Animated basketball court showing both teams, passes, and shots" role="img"></canvas><span class="court-caption">82–0 ARENA &nbsp; / &nbsp; LIVE BROADCAST</span><span class="court-caption right">${SEASON}<br>CURRENT PLAYERS</span>${!started?`<div class="tipoff-overlay" id="tipoff"><div class="eyebrow">ALL FIVE POSITIONS. ALL ON YOU.</div><h2>LET YOUR PICKS<br>DO THE TALKING.</h2><p>48 minutes. Two teams. One winner.</p><button class="primary" data-action="toggle-play">${icon('play')} TIP OFF AT 10×</button><small>10×: about 4:48 · 100×: about 29 seconds.</small></div>`:''}</div><div class="possession-bar"><span id="possession-play">READY FOR TIPOFF</span><span id="shot-clock">SHOT CLOCK · 24</span></div><div class="play-call" aria-live="off"><b id="call-label">TIPOFF</b><span id="call-text">The starting fives are ready. Let’s play basketball.</span></div><div class="timeline" role="progressbar" aria-label="Game progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="timeline-fill"></span></div><div class="broadcast-controls"><div class="control-group"><button class="control-button" data-action="toggle-play" id="play-control">${icon('play')} <span>Play</span></button><button class="control-button" data-action="rematch" title="Play a fresh randomized game with these lineups">${icon('reset')} Rematch</button><button class="control-button" data-action="sound" id="sound-control" aria-label="Enable game sounds" aria-pressed="false">${icon('mute')}</button></div><div class="control-group"><button class="control-button" data-action="announcer" id="announcer-control" aria-pressed="true" title="Spoken play-by-play at 1× speed">Announcer · 1×</button></div><div class="control-group"><span class="speed-label">GAME SPEED</span>${[1,5,10,20,100].map(n=>`<button class="speed-button ${speed===n?'active':''}" data-action="speed" data-speed="${n}" aria-pressed="${speed===n}">${n}×</button>`).join('')}</div></div>${announcerPanel()}</div><div id="quarter-score"></div><div class="box-scores"><div class="section-label"><h2>THE BOX SCORE</h2><small>EVERY POSSESSION COUNTS</small></div><div class="box-tabs" role="group" aria-label="Box score team">${draft.names.map((n,i)=>`<button data-action="box-team" data-team="${i}" class="${i===boxTeam?'active':''}" aria-pressed="${i===boxTeam}">${esc(n.toUpperCase())}</button>`).join('')}</div><div id="box-score" class="box-table-wrap"></div></div></section><aside class="arena-aside"><h2>COURTSIDE <span>PLAY-BY-PLAY</span></h2><div class="play-log" id="play-log"><p class="log-empty">Every bucket, board and big moment.<br>The story starts at tipoff.</p></div></aside></div><div class="arena-meta">Four 12-minute quarters · Five-minute overtime if tied · Space to pause · Switching tabs pauses the game · Spoken commentary at 1× · NBA stats drive player tendencies · Rematch generates a fresh game</div>${footer()}</main>`;
  court=new Court(document.querySelector('#court'),getLineups(draft));updateBroadcast(true);save();
}
function updateBox(snap){
  document.querySelectorAll('[data-action="box-team"]').forEach(b=>{b.classList.toggle('active',Number(b.dataset.team)===boxTeam);b.setAttribute('aria-pressed',String(Number(b.dataset.team)===boxTeam));});
  const lineup=getLineups(draft)[boxTeam];
  const totals=snap.stats[boxTeam].reduce((sum,p)=>({fga:sum.fga+p.fga,tpa:sum.tpa+p.tpa,tpm:sum.tpm+p.tpm}),{fga:0,tpa:0,tpm:0});
  document.querySelector('#box-score').innerHTML=`<table class="box-table"><thead><tr><th scope="col">PLAYER</th>${['PTS','REB','AST','STL','BLK','TO','FG','3PT','FT'].map(n=>`<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${snap.stats[boxTeam].map((s,i)=>`<tr><td><span>${POSITIONS[i]}</span>${esc(lineup[i].name)}</td><td>${s.pts}</td><td>${s.reb}</td><td>${s.ast}</td><td>${s.stl}</td><td>${s.blk}</td><td>${s.tov}</td><td>${s.fgm}/${s.fga}</td><td>${s.tpm}/${s.tpa}</td><td>${s.ftm}/${s.fta}</td></tr>`).join('')}</tbody></table><p class="shooting-summary">THREES: ${totals.tpm}/${totals.tpa} <span>· ${totals.fga?Math.round(totals.tpa/totals.fga*100):0}% OF FIELD-GOAL ATTEMPTS</span></p>`;
}
function updateBroadcast(force=false){
  if(view!=='arena'||!game||!court)return;
  const snap=snapshotAt(game,elapsed),clock=periodAt(elapsed,game.duration),finished=elapsed>=game.duration;
  document.querySelector('#score-0').textContent=snap.score[0];document.querySelector('#score-1').textContent=snap.score[1];
  document.querySelector('#period-label').textContent=finished?'FINAL':clock.label;
  document.querySelector('#game-clock').textContent=clockText(clock.remaining);
  document.querySelector('#speed-indicator').textContent=finished?`${game.duration>2880?'OVERTIME':'REGULATION'}`:`${speed}× SPEED`;
  const totalKnown=Math.max(2880,clock.period<=4?2880:2880+(clock.period-4)*300),pct=Math.min(100,elapsed/totalKnown*100);
  document.querySelector('#timeline-fill').style.width=`${pct}%`;document.querySelector('.timeline').setAttribute('aria-valuenow',Math.round(pct));
  if(force||snap.completed!==lastEvent){
    const recent=game.events.slice(Math.max(0,snap.completed-19),snap.completed+1).reverse();
    const latest=recent[0];
    if(latest){document.querySelector('#call-label').textContent=latest.points?`+${latest.points} PTS`:latest.type==='turnover'?'TO':latest.blocked?'BLOCK':'PLAY';document.querySelector('#call-label').style.color=latest.team===0?'var(--lime)':'var(--purple)';document.querySelector('#call-text').textContent=latest.text;}
    document.querySelector('#play-log').innerHTML=recent.length?recent.map(e=>{const start=e.period<=4?(e.period-1)*720:2880+(e.period-5)*300,remaining=(e.period<=4?720:300)-(e.end-start);return `<div class="log-event ${e.points?'points':''} ${e.team===1?'p2':''}"><small>${e.period<=4?`Q${e.period}`:`OT${e.period-4}`} · ${clockText(remaining)} &nbsp; <b>${e.score[0]}–${e.score[1]}</b></small>${esc(e.text)}</div>`;}).join(''):'<p class="log-empty">Every bucket, board and big moment.<br>The story starts at tipoff.</p>';
    updateBox(snap);
    const columns=Array.from({length:Math.max(4,clock.period)},(_,i)=>i<4?`Q${i+1}`:`OT${i-3}`);
    document.querySelector('#quarter-score').innerHTML=`<table class="quarter-table"><thead><tr><th scope="col">BY THE QUARTER</th>${columns.map(q=>`<th scope="col">${q}</th>`).join('')}<th scope="col">TOTAL</th></tr></thead><tbody>${[0,1].map(t=>`<tr><td>${esc(draft.names[t])}</td>${columns.map((_,i)=>`<td>${snap.quarters[t][i]??(i<clock.period?0:'—')}</td>`).join('')}<td>${snap.score[t]}</td></tr>`).join('')}</tbody></table>`;
    if(!force&&latest&&playing)crowd.react(latest,{game,elapsed});
    lastEvent=snap.completed;
  }
  const active=snap.current,progress=active?(elapsed-active.start)/active.duration:1,previous=active?game.events[active.index-1]:game.events.at(-1);
  court.draw(active,progress,previous,finished);
  const playLabel=finished?'FINAL BUZZER':active?active.ftAttempt&&progress>=active.motion.freeThrowStart?'FREE THROWS':active.shotValue===3&&progress>=active.motion.releaseAt?'3-POINT ATTEMPT':active.motion.advance&&progress<active.motion.entryEnd?(progress<active.motion.outletEnd?(active.motion.inbound?'INBOUND & OUTLET':'OUTLET PASS'):active.transition?'RUNNING THE FAST BREAK':'BRINGING IT UP COURT'):active.motion.label:'READY FOR TIPOFF';
  document.querySelector('#possession-play').textContent=playLabel;
  document.querySelector('#shot-clock').textContent=finished?'':active&&progress<active.motion.releaseAt?`SHOT CLOCK · ${Math.max(0,Math.ceil(active.shotClockStart-(elapsed-active.start)))}`:'SHOT CLOCK · —';
  announcer.update({game,elapsed,snap,lineups:court.lineups,names:draft.names,playing,speed});
  if(finished&&!document.querySelector('.final-banner')){
    const winner=game.winner,lineup=getLineups(draft)[winner];
    const mvp=game.stats[winner].map((s,i)=>({s,p:lineup[i],impact:s.pts+s.reb*1.2+s.ast*1.5+s.stl*2+s.blk*2-s.tov})).sort((a,b)=>b.impact-a.impact)[0];
    document.querySelector('#final-result').innerHTML=`<div class="final-banner"><div><div class="eyebrow">FINAL · ${game.score[0]}–${game.score[1]}${game.duration>2880?' · OVERTIME':''}</div><h2>${esc(draft.names[winner])} TAKES THE WIN.</h2><p>Player of the game: ${esc(mvp.p.name)} · ${mvp.s.pts} PTS / ${mvp.s.reb} REB / ${mvp.s.ast} AST</p></div><div class="final-actions"><button class="secondary" data-action="rematch">${icon('reset')} REMATCH</button><button class="primary" data-action="new">RUN A NEW DRAFT ${icon('arrow')}</button></div></div>`;
  }
  updateControls();
}
function updateControls(){
  const finished=game&&elapsed>=game.duration;
  updateVoiceControls();updateSound();
  const btn=document.querySelector('#play-control');if(!btn)return;
  btn.disabled=finished;btn.innerHTML=`${icon(playing||voiceStarting?'pause':'play')} <span>${finished?'Final':voiceStarting?'Cancel voice loading':playing?'Pause':started?'Resume':'Play'}</span>`;
  const tipoff=document.querySelector('#tipoff button');if(tipoff)tipoff.innerHTML=`${icon(voiceStarting?'pause':'play')} ${voiceStarting?'CANCEL VOICE LOADING':`TIP OFF AT ${speed}×`}`;
  const live=document.querySelector('#live-state');live.innerHTML=`<span class="status-dot" style="${!playing?'animation:none':''}"></span> ${finished?'FINAL BUZZER':playing?'LIVE NOW':started?'PAUSED':'READY FOR TIPOFF'}`;
}
async function play(){
  if(!game||elapsed>=game.duration||view!=='arena'||modal.open||playing||voiceStarting)return;
  const request=++playRequest;
  clearTimeout(crowdFinishTimer);
  if(sound){void crowd.unlock();initAudio();}
  if(speed===1&&announcer.enabled){
    voiceStarting=true;updateControls();
    try{await announcer.prepare(game,elapsed,getLineups(draft),draft.names);}
    catch{if(request===playRequest){voiceStarting=false;updateControls();notify('Neural voices could not load. Retry the download, or turn the announcer off to play.');}return;}
    if(request!==playRequest)return;
  }
  voiceStarting=false;started=true;playing=true;if(sound)void crowd.start();document.querySelector('#tipoff')?.remove();lastFrame=performance.now();saveAt=lastFrame;updateControls();save();frame=requestAnimationFrame(tick);
}
function pause(){playRequest++;voiceStarting=false;announcer.stop();crowd.stop();clearTimeout(crowdFinishTimer);playing=false;cancelAnimationFrame(frame);updateControls();save();}
function tick(now){
  if(!playing||view!=='arena')return;
  elapsed=Math.min(game.duration,elapsed+(now-lastFrame)/1000*speed);lastFrame=now;
  updateBroadcast();
  if(elapsed>=game.duration){playing=false;if(sound)beep(190,.5,.025);crowdFinishTimer=setTimeout(()=>crowd.stop(),12000);updateControls();save();return;}
  if(now-saveAt>2000){save();saveAt=now;}
  frame=requestAnimationFrame(tick);
}
function initAudio(){try{audioContext??=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume();}catch{sound=false;}}
function beep(frequency,duration,gain){if(!sound||!audioContext)return;const oscillator=audioContext.createOscillator(),volume=audioContext.createGain();oscillator.frequency.value=frequency;oscillator.type='sine';volume.gain.setValueAtTime(gain,audioContext.currentTime);volume.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+duration);oscillator.connect(volume);volume.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+duration);}
function updateSound(){const b=document.querySelector('#sound-control');if(b){b.innerHTML=icon(sound?'sound':'mute');b.setAttribute('aria-label',sound?'Mute crowd':'Enable crowd');b.setAttribute('title',sound?'Mute crowd':'Enable crowd');b.setAttribute('aria-pressed',String(sound));}const slider=document.querySelector('#crowd-volume');if(slider)slider.value=Math.round(crowd.volume*100);const value=document.querySelector('#crowd-volume-value');if(value)value.textContent=sound?`${Math.round(crowd.volume*100)}%`:'Muted';}

if(view==='arena'&&game)renderArena();else renderDraft();
