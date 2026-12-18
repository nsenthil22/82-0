// Classification uses only the completed possession, never future scoring.
export function broadcastMoment(e,game){
  const end=e.period<=4?e.period*720:2880+(e.period-4)*300;
  const close=Math.abs(e.scoreBefore[0]-e.scoreBefore[1])<=5;
  const clutch=e.period>=4&&end-e.end<=120&&close;
  const fieldGoal=e.made&&e.shotValue>0&&!e.ftAttempt;
  const tookLead=e.scoreBefore[e.team]<=e.scoreBefore[1-e.team]&&e.score[e.team]>e.score[1-e.team];
  const tied=e.score[e.team]===e.score[1-e.team];
  // The horn is an event boundary, but the animated shot can land well before
  // it. Only call a buzzer-beater if the visible make is within the last second.
  const rimTime=e.start+(e.motion?.rimAt??1)*e.duration;
  const atHorn=e.end===end&&end-rimTime<=1;
  if(e.end===game.duration){
    if(fieldGoal&&atHorn&&tookLead)return 'winner';
    return Math.abs(e.score[0]-e.score[1])<=6?'closeFinal':'finish';
  }
  if(e.end===end)return fieldGoal&&atHorn?'buzzer':e.period>=4&&tied?'overtime':'period-end';
  if(e.blocked)return clutch?'clutchBlock':'block';
  if(e.stolen)return clutch?'clutchSteal':'steal';
  if(clutch&&fieldGoal)return tookLead?'lead':tied?'tie':'clutchMake';
  if(clutch&&!e.made&&e.shotValue&&!e.ftAttempt)return 'clutchMiss';
  if(fieldGoal&&e.period>=3&&close&&tookLead)return 'lead';
  if(e.andOne)return e.ftMade?'andOne-made':'andOne-miss';
  if(e.ftAttempt){
    if(e.ftMade===0)return 'ft-miss';
    if(e.ftMade===e.ftAttempt)return ['','ft-one','ft-two','ft-three'][e.ftAttempt];
    return e.ftAttempt===2?'ft-oneOfTwo':e.ftMade===1?'ft-oneOfThree':'ft-twoOfThree';
  }
  if(e.type==='turnover')return 'turnover';
  if(e.type==='foul')return 'foul';
  if(fieldGoal&&e.shotValue===3)return 'three';
  if(fieldGoal&&e.type==='dunk')return 'dunk';
  if(fieldGoal)return 'two';
  if(e.rebounder!==null&&e.reboundTeam===e.team)return 'offensive-board';
  return e.shotValue?'miss':null;
}
