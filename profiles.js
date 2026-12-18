const boundProfile=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// Per-minute rates preserve a player's offensive role when every starter plays
// 48 minutes. Small samples shrink toward a position/skill prior; this is a
// simulation estimate, not a claim that observed percentages are exact talent.
export function basketballProfile(player,totals){
  const s=player.skills,center=player.positions.includes('C'),guard=player.positions.includes('PG');
  const prior={
    fga36:boundProfile(11+(s.inside-75)*.15+(s.shooting-70)*.1,7,22),
    fta36:boundProfile(2.4+(s.inside-78)*.13,1,8),
    tov36:guard?2.5:center?1.8:2,
    ast36:boundProfile(.8+(s.creation-45)*.15,.5,9),
    orb36:center?3.2:guard?.65:1.4,
    drb36:boundProfile((s.rebound-20)*.095,1.5,9),
    stl36:boundProfile(.9+(s.defense-75)*.025,.5,1.7),
    blk36:center?1.5:guard?.2:.6,
    pf36:3,
    threeShare:s.shooting<40?0:boundProfile((s.shooting-48)*.012,0,.68),
    twoPct:boundProfile(.5+(s.inside-75)*.0035,.4,.65),
    threePct:boundProfile(.31+(s.shooting-70)*.0025,.2,.43),
    ftPct:s.ft/100,
  };
  if(!totals||totals.unavailable)return {...prior,estimated:true,seasonLabel:'Estimated',sampleMinutes:0,usage36:prior.fga36+.44*prior.fta36+prior.tov36};
  const minutes=totals.minutes;
  const rate=(key,priorRate)=> (totals[key]*36+priorRate*180)/(minutes+180);
  const pct=(made,attempted,baseline,priorAttempts)=>(made+baseline*priorAttempts)/(attempted+priorAttempts);
  const profile={
    fga36:rate('fga',prior.fga36),fta36:rate('fta',prior.fta36),tov36:rate('tov',prior.tov36),
    ast36:rate('ast',prior.ast36),orb36:rate('orb',prior.orb36),drb36:rate('drb',prior.drb36),
    stl36:rate('stl',prior.stl36),blk36:rate('blk',prior.blk36),pf36:rate('pf',prior.pf36),
    // Preserve a non-shooting big's zero three-point tendency.
    threeShare:totals.tpa===0&&totals.fga>=35?0:pct(totals.tpa,totals.fga,prior.threeShare,20),
    twoPct:pct(totals.fgm-totals.tpm,totals.fga-totals.tpa,prior.twoPct,60),
    threePct:pct(totals.tpm,totals.tpa,prior.threePct,75),
    ftPct:pct(totals.ftm,totals.fta,prior.ftPct,35),
    estimated:false,seasonLabel:totals.seasonLabel,sampleMinutes:minutes,
  };
  profile.usage36=profile.fga36+.44*profile.fta36+profile.tov36;
  return profile;
}
