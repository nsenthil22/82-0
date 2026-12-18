const COLORS=['#c4f467','#b59aff'];
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}

export class Court {
  constructor(canvas,lineups){this.canvas=canvas;this.lineups=lineups;this.ctx=canvas.getContext('2d');this.portraits=[[],[]];this.resize();this.observer=new ResizeObserver(()=>{this.resize();if(this.lastArgs)this.draw(...this.lastArgs);});this.observer.observe(canvas);lineups.forEach((team,t)=>team.forEach((p,i)=>{const img=new Image();this.portraits[t][i]=img;img.onload=()=>{if(!this.destroyed&&this.lastArgs)this.draw(...this.lastArgs);};if(p.headshot)img.src=p.headshot;}));}
  resize(){const rect=this.canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);this.canvas.width=Math.round(rect.width*dpr);this.canvas.height=Math.round(rect.height*dpr);this.width=1000;this.height=1000*rect.height/rect.width;}
  destroy(){this.destroyed=true;this.observer.disconnect();}
  floor(){
    const c=this.ctx,W=1000,H=this.height;
    c.fillStyle='#192115';c.fillRect(0,0,W,H);
    const courtW=872,courtH=464,x=64,y=(H-courtH)/2;
    this.bounds={x,y,w:courtW,h:courtH};
    c.save();c.translate(x,y);
    c.shadowColor='#0006';c.shadowBlur=22;c.fillStyle='#9b956e';rounded(c,0,0,courtW,courtH,3);c.fill();c.shadowBlur=0;
    c.save();c.beginPath();c.rect(0,0,courtW,courtH);c.clip();
    for(let i=0;i<40;i++){c.fillStyle=i%3===0?'#a4a07a':i%3===1?'#a09a73':'#a8a17a';c.fillRect(i*24,0,24,courtH);c.strokeStyle='#5e5b4212';c.lineWidth=1;c.strokeRect(i*24,0,24,courtH);for(let j=0;j<4;j++){let yy=j*145+(i%3)*44;c.beginPath();c.moveTo(i*24,yy);c.lineTo(i*24+24,yy);c.stroke();}}
    c.restore();
    c.fillStyle='#445136';c.fillRect(0,courtH/2-78,174,156);c.fillRect(courtW-174,courtH/2-78,174,156);
    c.strokeStyle='#e4e2c9';c.lineWidth=2.2;c.strokeRect(10,10,courtW-20,courtH-20);
    c.beginPath();c.moveTo(courtW/2,10);c.lineTo(courtW/2,courtH-10);c.stroke();
    c.beginPath();c.arc(courtW/2,courtH/2,58,0,Math.PI*2);c.stroke();
    for(const side of [0,1]){
      c.save();if(side){c.translate(courtW,0);c.scale(-1,1);}
      c.strokeRect(10,courtH/2-78,164,156);
      c.beginPath();c.arc(174,courtH/2,58,-Math.PI/2,Math.PI/2);c.stroke();
      c.setLineDash([6,7]);c.beginPath();c.arc(174,courtH/2,58,Math.PI/2,Math.PI*1.5);c.stroke();c.setLineDash([]);
      const threeRadius=courtW*23.75/94,corner=courtH*3/50,threeAngle=Math.asin((courtH/2-corner)/threeRadius),join=52+Math.cos(threeAngle)*threeRadius;
      c.beginPath();c.moveTo(10,corner);c.lineTo(join,corner);c.arc(52,courtH/2,threeRadius,-threeAngle,threeAngle);c.lineTo(10,courtH-corner);c.stroke();
      c.beginPath();c.arc(52,courtH/2,37,-Math.PI/2,Math.PI/2);c.stroke();
      c.strokeStyle='#faf5da';c.lineWidth=4;c.beginPath();c.moveTo(38,courtH/2-30);c.lineTo(38,courtH/2+30);c.stroke();
      c.strokeStyle='#e96b34';c.lineWidth=4;c.beginPath();c.arc(52,courtH/2,8,0,Math.PI*2);c.stroke();
      c.restore();
    }
    c.fillStyle='#4a553b';c.textAlign='center';c.textBaseline='middle';c.font='800 41px "Barlow Condensed", Impact, sans-serif';c.fillText('82–0',courtW/2,courtH/2-1);
    c.fillStyle='#4f573e';c.font='600 9px "DM Sans", sans-serif';c.fillText('EARN EVERY WIN',courtW/2,courtH/2+27);
    c.save();c.translate(27,courtH/2);c.rotate(-Math.PI/2);c.fillStyle='#e0e4c8';c.font='600 11px "DM Sans", sans-serif';c.fillText('BUILD YOUR LEGACY',0,0);c.restore();
    c.save();c.translate(courtW-27,courtH/2);c.rotate(Math.PI/2);c.fillStyle='#e0e4c8';c.font='600 11px "DM Sans", sans-serif';c.fillText('THE 82–0 ARENA',0,0);c.restore();
    c.restore();
    c.fillStyle='#92a180';c.font='600 10px "DM Sans", sans-serif';c.textAlign='center';c.fillText('HOME',x+190,y+courtH+24);c.fillText('AWAY',x+courtW-190,y+courtH+24);
  }
  point(u,v){const b=this.bounds;return{x:b.x+b.w*u,y:b.y+b.h*v};}
  player(team,index,p,ballHandler){
    const c=this.ctx,player=this.lineups[team][index];
    c.save();c.translate(p.x,p.y);
    c.fillStyle='#0004';c.beginPath();c.ellipse(1,25,22,6,0,0,Math.PI*2);c.fill();
    const runSpeed=p.speed??0;
    const stride=this.moving?Math.sin(this.motion*(8+Math.min(24,runSpeed)*.28)+index*1.9)*Math.min(3,runSpeed*.17):0;
    // Two tiny sneakers underneath an oversized head: no torso or jersey.
    for(const [x,dy] of [[-8,stride],[8,-stride]]){c.fillStyle='#172111';c.beginPath();c.ellipse(x,24+dy,7,3.8,x<0?-.15:.15,0,Math.PI*2);c.fill();c.fillStyle='#f5f4df';c.beginPath();c.ellipse(x,22.5+dy,6.5,3,x<0?-.15:.15,0,Math.PI*2);c.fill();c.fillStyle=COLORS[team];c.fillRect(x-2,21+dy,4,2);}
    const portrait=this.portraits[team][index];
    c.save();
    if(portrait?.complete&&portrait.naturalWidth){
      // Crop the face from the upper portion of ESPN's bust photo.
      const w=portrait.naturalWidth,h=portrait.naturalHeight;
      c.drawImage(portrait,w*.29,h*.015,w*.42,h*.60,-23,-26,46,46);
    }else{c.fillStyle=COLORS[team];c.textAlign='center';c.textBaseline='middle';c.font='800 19px "Barlow Condensed",Arial,sans-serif';c.fillText(player.name.split(' ').map(n=>n[0]).slice(0,2).join(''),0,-2);}
    c.restore();
    c.font='600 10px "DM Sans",Arial,sans-serif';let name=player.name.split(' ').slice(-1)[0];if(['Jr.','III','II'].includes(name))name=player.name.split(' ').slice(-2).join(' ');
    const textW=c.measureText(name).width;c.fillStyle='#10160ed9';rounded(c,-textW/2-5,33,textW+10,16,3);c.fill();c.fillStyle=COLORS[team];c.textAlign='center';c.textBaseline='middle';c.fillText(name,0,41);c.restore();
  }
  ball(x,y,scale=1){const c=this.ctx;c.save();c.translate(x,y);c.scale(scale,scale);c.fillStyle='#ef9347';c.strokeStyle='#4d2c12';c.lineWidth=1.2;c.beginPath();c.arc(0,0,6,0,Math.PI*2);c.fill();c.stroke();c.beginPath();c.moveTo(-6,0);c.lineTo(6,0);c.moveTo(0,-6);c.lineTo(0,6);c.stroke();c.restore();}
  positionsAt(event,progress){
    const frames=event.motion.frames;
    let next=frames.findIndex(f=>f.at>=progress);if(next<0)next=frames.length-1;
    const index=Math.max(0,next-1),a=frames[index],b=frames[next],span=Math.max(.0001,b.at-a.at);
    const before=frames[Math.max(0,index-1)],after=frames[Math.min(frames.length-1,next+1)];
    const t=clamp01((progress-a.at)/span),t2=t*t,t3=t2*t;
    // Continuous tangents let runners cross intermediate waypoints without
    // stopping at each one. Monotone interpolation avoids cutting corners
    // beyond the court boundary or drifting while a player is stationary.
    const tangent=(l,r)=>l*r>0?2*l*r/(l+r):0;
    return a.players.map((team,owner)=>team.map((p,i)=>{
      const result={};
      for(const key of ['x','y']){
        const q=b.players[owner][i][key],slope=(q-p[key])/span;
        const left=(p[key]-before.players[owner][i][key])/Math.max(.0001,a.at-before.at);
        const right=(after.players[owner][i][key]-q)/Math.max(.0001,after.at-b.at);
        const v=(2*t3-3*t2+1)*p[key]+(t3-2*t2+t)*span*tangent(left,slope)+(-2*t3+3*t2)*q+(t3-t2)*span*tangent(slope,right);
        result[key]=Math.max(Math.min(p[key],q),Math.min(Math.max(p[key],q),v));
      }
      return result;
    }));
  }
  draw(event,progress,previous=null,ended=false){
    this.lastArgs=[event,progress,previous,ended];this.motion=event?event.start+progress*event.duration:0;this.moving=!!event&&!ended;
    const c=this.ctx;if(!c)return;
    c.setTransform(this.canvas.width/1000,0,0,this.canvas.height/this.height,0,0);this.floor();
    const e=event??previous;
    const positions=e?.motion?this.positionsAt(e,event?progress:1).map(team=>team.map(p=>this.point(p.x,p.y))):[0,1].map(team=>Array.from({length:5},(_,i)=>this.point(team===0?.26:.74,.16+i*.17)));
    let handler=e?.motion.ballStart??{team:0,index:0};
    if(event)for(const pass of event.motion.passes)if(progress>=pass.end)handler={team:event.team,index:pass.to};
    if(event&&progress>=.94)handler=event.motion.ballEnd;
    const step=event?Math.min(.01,.06/event.duration):0;
    const p0=event?this.positionsAt(event,Math.max(0,progress-step)):null,p1=event?this.positionsAt(event,Math.min(1,progress+step)):null;
    const dt=event?Math.max(.001,(Math.min(1,progress+step)-Math.max(0,progress-step))*event.duration):1;
    const order=positions.flatMap((team,t)=>team.map((p,i)=>({t,i,p}))).sort((a,b)=>a.p.y-b.p.y);
    for(const {t,i,p} of order){
      const jump=event&&t===event.team&&i===event.shooter&&event.shotValue>0&&progress>event.motion.releaseAt-.07&&progress<event.motion.rimAt?Math.sin(clamp01((progress-event.motion.releaseAt+.07)/.18)*Math.PI)*9:0;
      const runSpeed=event?Math.hypot((p1[t][i].x-p0[t][i].x)*94,(p1[t][i].y-p0[t][i].y)*50)/dt:0;
      this.player(t,i,{x:p.x,y:p.y-24-jump,speed:runSpeed},handler.team===t&&handler.index===i);
    }
    if(event)this.drawPossessionBall(event,progress,positions,handler);
    else if(e?.motion){const holder=e.motion.ballEnd,p=positions[holder.team][holder.index];this.ball(p.x+13,p.y-17);}
    else this.ball(500,this.height/2);
    if(ended){c.fillStyle='#0c140dc9';c.fillRect(0,this.height/2-39,1000,78);c.fillStyle='#e9efd9';c.textAlign='center';c.font='800 43px "Barlow Condensed",Impact,sans-serif';c.fillText('FINAL BUZZER',500,this.height/2+14);}
  }
  drawPossessionBall(e,p,positions,handler){
    const m=e.motion,c=this.ctx,shooter=positions[e.team][e.shooter],rim=this.point(m.basket.x,m.basket.y);
    const hand=pos=>({x:pos.x+12,y:pos.y-19});
    const flight=(from,to,t,arc=65)=>{
      t=clamp01(t);const x=lerp(from.x,to.x,t),y=lerp(from.y,to.y,t);
      c.fillStyle='#0003';c.beginPath();c.ellipse(x,y+9,6,3,0,0,Math.PI*2);c.fill();
      this.ball(x,y-Math.sin(t*Math.PI)*arc,1+Math.sin(t*Math.PI)*.18);
    };
    const finish=(from,start)=>{
      const end=hand(positions[m.ballEnd.team][m.ballEnd.index]);
      flight(from,end,(p-start)/Math.max(.001,1-start),e.rebounder!==null?26:12);
    };
    if(e.ftAttempt>0&&p>=m.freeThrowStart){
      const end=m.freeThrowEnd??.89,portion=(p-m.freeThrowStart)/(end-m.freeThrowStart),attempt=Math.min(e.ftAttempt-1,Math.floor(portion*e.ftAttempt));
      if(p>=end){finish(rim,end);return;}
      const stage=portion*e.ftAttempt-attempt,from={x:shooter.x,y:shooter.y-42},made=e.freeThrows[attempt];
      if(stage<.20){const h=hand(shooter);this.ball(h.x,h.y);return;}
      const target=made?rim:{x:rim.x+(rim.x>500?-18:18),y:rim.y+18};
      flight(from,target,(stage-.20)/.67,60);return;
    }
    const hasShot=e.shotValue>0&&(e.ftAttempt===0||e.andOne);
    if(hasShot&&p>=m.releaseAt){
      const release=this.positionsAt(e,m.releaseAt)[e.team][e.shooter],ground=this.point(release.x,release.y),from={x:ground.x,y:ground.y-43};
      if(p<m.rimAt){
        let target=rim;
        if(e.blocked){const d=positions[1-e.team][e.defender];target={x:d.x,y:d.y-40};}
        flight(from,target,(p-m.releaseAt)/(m.rimAt-m.releaseAt),e.type==='dunk'?22:e.blocked?35:e.shotValue===3?95:62);return;
      }
      if(e.andOne){flight(rim,hand(shooter),(p-m.rimAt)/(m.freeThrowStart-m.rimAt),15);return;}
      if(e.blocked){const d=positions[1-e.team][e.defender];finish({x:d.x,y:d.y-34},m.rimAt);return;}
      if(e.made&&p<m.rimAt+.045){this.ball(rim.x,rim.y+(p-m.rimAt)*180);return;}
      finish(rim,m.rimAt+(e.made?.045:0));return;
    }
    if(e.type==='turnover'&&p>=m.releaseAt){finish(hand(shooter),m.releaseAt);return;}
    for(const pass of m.passes){
      if(p>=pass.start&&p<pass.end){
        const a=this.positionsAt(e,pass.start)[e.team][pass.from],b=this.positionsAt(e,pass.end)[e.team][pass.to];
        flight(hand(this.point(a.x,a.y)),hand(this.point(b.x,b.y)),(p-pass.start)/(pass.end-pass.start),8);return;
      }
    }
    const h=hand(positions[handler.team][handler.index]);
    this.ball(h.x,h.y+Math.abs(Math.sin(this.motion*8))*9);
  }

}
function clamp01(v){return Math.max(0,Math.min(1,v));}
