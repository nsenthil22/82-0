import roster from './rosters.json' with { type: 'json' };
import estimates from './ratings.json' with { type: 'json' };
import statsSnapshot from './player-stats.json' with { type: 'json' };
import { basketballProfile } from './profiles.js';

export const POSITIONS = ['PG','SG','SF','PF','C'];
export const POSITION_NAMES = { PG:'Point guard', SG:'Shooting guard', SF:'Small forward', PF:'Power forward', C:'Center' };
export const ROSTER_DATE = roster.fetchedAt.slice(0,10);
export const SEASON = roster.teams[0].season;
export const STATS_DATE = statsSnapshot.fetchedAt.slice(0,10);
export const STATS_VERSION = statsSnapshot.fetchedAt;
export const STATS_COVERAGE = statsSnapshot.coverage;
export const STATS_SEASON = statsSnapshot.latestSeason;
export const TEAMS = roster.teams.map(({ players,...team })=>team);
export const TEAM_BY_ID = Object.fromEntries(TEAMS.map(t=>[t.id,t]));
const normalize = s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").toLowerCase();
const eligibility = { G:['PG','SG'], F:['SF','PF'], C:['C'], PG:['PG'], SG:['SG'], SF:['SF'], PF:['PF'], 'G-F':['SG','SF'], 'F-G':['SG','SF'], 'F-C':['PF','C'], 'C-F':['PF','C'] };
// Specific basketball roles override broad G/F labels in the roster feed.
// This prevents, for example, a frontcourt big being assigned at small forward.
const positionProfiles={};
for(const [positions,names] of [
  [['PG'],['Stephen Curry','Trae Young','Ja Morant','LaMelo Ball','Luka Doncic','Jalen Brunson','Tyrese Haliburton','Darius Garland','De’Aaron Fox',"De'Aaron Fox",'Mike Conley','Chris Paul','Fred VanVleet','Tyus Jones','Tre Jones','T.J. McConnell','Scoot Henderson','Dennis Schroder','Jose Alvarado','Jordan McLaughlin','Payton Pritchard','Dylan Harper','Darryn Peterson']],
  [['PG','SG'],['Shai Gilgeous-Alexander','Cade Cunningham','Kyrie Irving','James Harden','Jamal Murray','Tyrese Maxey','Devin Booker','Jrue Holiday','Derrick White','Amen Thompson','Stephon Castle','Coby White','Immanuel Quickley','Dejounte Murray','Josh Giddey','Austin Reaves']],
  [['SG','SF'],['Jimmy Butler III','Jaylen Brown','Paul George','DeMar DeRozan','Anthony Edwards','Donovan Mitchell','Desmond Bane','Brandon Miller','Klay Thompson','Zach LaVine','Norman Powell','Mikal Bridges','Luguentz Dort','Dyson Daniels','Herbert Jones','Max Strus','RJ Barrett','Andrew Wiggins','Bennedict Mathurin']],
  [['SF','PF'],['LeBron James','Jayson Tatum','Kevin Durant','Kawhi Leonard','Franz Wagner','Paolo Banchero','Scottie Barnes','Jalen Williams','Deni Avdija','Cooper Flagg','OG Anunoby','Brandon Ingram','Kyle Kuzma','Jabari Smith Jr.','Keegan Murray','Michael Porter Jr.','Cameron Johnson','Jalen Johnson','Ace Bailey','Nate Ament','AJ Dybantsa']],
  [['PF','C'],['Anthony Davis','Giannis Antetokounmpo','Draymond Green','Karl-Anthony Towns','Evan Mobley','Bam Adebayo','Pascal Siakam','Jaren Jackson Jr.','Kristaps Porzingis','Chet Holmgren','Domantas Sabonis','Julius Randle','Zion Williamson','Aaron Gordon','John Collins','Naz Reid','Bobby Portis','Al Horford','Kyle Filipowski','Isaiah Stewart','Santi Aldama','P.J. Washington','Matas Buzelis','Cameron Boozer','Chris Cenac Jr.','Amari Williams']],
  [['SF','PF'],['Lauri Markkanen','Jerami Grant','Tobias Harris','Harrison Barnes','Jonathan Kuminga','Jeremy Sochan']],
  [['C'],['Nikola Jokic','Joel Embiid','Rudy Gobert','Myles Turner','Brook Lopez','Jarrett Allen','Ivica Zubac','Alperen Sengun','Walker Kessler','Dereck Lively II','Daniel Gafford','Nic Claxton','Jalen Duren','Deandre Ayton','DeAndre Jordan','Clint Capela','Steven Adams','Donovan Clingan','Zach Edey','Yang Hansen','Jakob Poeltl','Nikola Vucevic','Mark Williams','Isaiah Hartenstein','Victor Wembanyama','Ryan Kalkbrenner','Khaman Maluach']]
])for(const name of names)positionProfiles[normalize(name)]=positions;
const currentOverall = { 'lebron james':92, 'stephen curry':95, 'kevin durant':92, 'james harden':88, 'kawhi leonard':91, 'paul george':84, 'damian lillard':87, 'kyrie irving':89, 'russell westbrook':78, 'mike conley':77, 'chris paul':76, 'klay thompson':79, 'draymond green':83, 'demar derozan':85, 'jimmy butler':88, 'brook lopez':79, 'kevin love':73, 'kyle lowry':73, 'bradley beal':80, 'anthony davis':94, 'nikola jokic':99, 'shai gilgeous-alexander':98, 'luka doncic':97, 'giannis antetokounmpo':97, 'anthony edwards':95, 'jayson tatum':95 };
const newStars = {
  'jimmy butler iii':[88,93,65,85,93,74],
  'cade cunningham':[94,91,87,96,79,72], 'victor wembanyama':[96,93,83,78,99,96],
  'paolo banchero':[91,94,78,85,79,83], 'franz wagner':[90,91,85,85,85,73],
  'evan mobley':[92,89,67,76,98,92], 'darius garland':[88,85,92,94,63,39],
  'tyrese maxey':[92,94,92,87,70,47], 'jalen williams':[92,93,89,85,93,68],
  'alenperen sengun':[91,95,50,93,76,93], 'alperen sengun':[91,95,50,93,76,93],
  'scottie barnes':[90,90,70,89,92,87], 'cooper flagg':[87,88,79,83,93,84],
  'chet holmgren':[91,91,84,66,98,87], 'jalen johnson':[89,91,76,84,82,87],
  'austin reaves':[87,91,88,87,73,55], 'desmond bane':[87,85,94,81,80,57],
  'derrick white':[88,81,90,83,96,51], 'aaron gordon':[85,96,73,75,91,81],
  'mikal bridges':[86,87,87,74,92,56], 'og anunoby':[86,84,89,63,98,62],
  'josh hart':[83,81,71,78,90,91], 'dillon brooks':[81,79,82,60,92,57],
  'lauri markkanen':[88,91,95,57,73,84], 'deaaron fox':[91,97,81,91,82,50],
  "de'aaron fox":[91,97,81,91,82,50], 'jalen green':[85,93,86,73,63,52],
  'amen thompson':[87,95,42,84,97,84], 'ausar thompson':[82,87,36,69,96,84],
  'ivica zubac':[86,91,10,61,88,96], 'jarrett allen':[87,93,10,61,93,96],
  'isaiah hartenstein':[84,83,24,83,91,91], 'myles turner':[85,86,85,47,96,76],
  'nic claxton':[82,89,10,54,94,88], 'walker kessler':[83,88,10,42,96,95],
  'anfernee simons':[82,82,93,80,49,34], 'cj mccollum':[82,88,90,79,56,44],
  'payton pritchard':[82,79,93,83,65,43], 'coby white':[84,88,89,83,66,51],
  'dyson daniels':[83,79,70,79,99,63], 'trey murphy iii':[85,86,95,63,84,61],
  'deni avdija':[85,89,81,81,86,80], 'shaedon sharpe':[82,94,82,66,64,61],
  'scoot henderson':[79,86,74,86,67,48], 'keegan murray':[81,81,89,51,84,73],
  'brandon miller':[86,88,92,75,80,65], 'jalen suggs':[82,80,83,76,96,51],
  'zach lavine':[87,96,94,77,59,55], 'nikola vucevic':[83,91,84,78,58,92],
  'julius randle':[87,94,77,85,64,89], 'rj barrett':[84,92,80,76,70,71],
  'immanuel quickley':[82,80,89,84,78,47], 'deandre ayton':[82,92,23,51,73,94],
  'kristaps porzingis':[87,91,91,54,95,80], 'dejounte murray':[84,86,81,90,81,67],
  'jalen duren':[82,93,10,55,78,97], 'reed sheppard':[79,76,92,84,80,39],
  'stephon castle':[83,91,65,85,91,59], 'dylan harper':[82,90,77,88,78,64],
};
export const ENTRIES = roster.teams.flatMap(team=>team.players.map(p=> {
  const positions = positionProfiles[normalize(p.name)] ?? eligibility[p.position];
  if(!positions) throw new Error(`Unsupported roster position: ${p.position}`);
  const key=normalize(p.name), known=estimates[key], star=newStars[key];
  const overall=currentOverall[key]??star?.[0]??known?.overall??(p.experience===0?71:Math.min(77,73+p.experience));
  const center=positions.includes('C'), forward=positions.includes('PF');
  const base={inside:center?83:forward?78:73,shooting:center?27:forward?68:76,creation:center?45:forward?59:75,defense:center?79:forward?74:69,rebound:center?86:forward?73:43,ft:center?69:forward?75:80};
  let skills=star?{inside:star[1],shooting:star[2],creation:star[3],defense:star[4],rebound:star[5],ft:Math.round(65+star[2]*.23)}:known?.skills??base;
  if(known && currentOverall[key]) { const diff=currentOverall[key]-known.overall; skills=Object.fromEntries(Object.entries(skills).map(([k,v])=>[k,k==='ft'?v:Math.max(10,Math.min(99,v+diff))])); }
  const archetype=known?.archetype??(skills.shooting>=90?'Perimeter threat':skills.defense>=93?'Defensive anchor':skills.creation>=90?'Floor general':skills.inside>=92?'Elite finisher':center?'Interior presence':forward?'Versatile forward':'Backcourt creator');
  const seasonStats=statsSnapshot.players[p.id];
  const entry={...p,id:`${p.id}-${team.id}`,personId:p.id,team:team.id,positions,overall,skills,archetype,seasonStats};
  entry.basketball=basketballProfile(entry,seasonStats);
  return entry;
})).sort((a,b)=>b.overall-a.overall||a.name.localeCompare(b.name));
export const PLAYERS=ENTRIES;
export const ENTRY_BY_ID=Object.fromEntries(ENTRIES.map(p=>[p.id,p]));
const currentStatsCount = ENTRIES.filter(player => player.seasonStats?.season === STATS_SEASON).length;
export const ARCHIVE_NOTE = `ESPN stats updated ${STATS_DATE}. Of the ${ENTRIES.length} players in the draft, ${currentStatsCount} use ${SEASON} regular-season totals, ${STATS_COVERAGE - currentStatsCount} use prior-season totals, and ${ENTRIES.length - STATS_COVERAGE} use position and skill estimates. The simulation adjusts for small samples. Overall ratings, matchup adjustments and position eligibility are game estimates.`;
