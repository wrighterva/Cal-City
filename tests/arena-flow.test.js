"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const playsSource=fs.readFileSync("plays.js","utf8");
function engine(){
 const context={window:{}};
 vm.runInNewContext(playsSource,context);
 return context.window.CalCityPlays;
}
function game(){
 return {teams:[
  {name:"Lions",players:[{name:"A1"},{name:"A2"},{name:"A3"}]},
  {name:"Rims",players:[{name:"B1"},{name:"B2"},{name:"B3"}]}
 ]};
}
function play(overrides={}){
 return Object.assign({
  team:0,kind:"possession",scoringType:"fieldGoal",player:0,handler:0,
  screener:2,defender:0,shot:"three",location:"topKey",sequence:1,
  playType:"driveAndKick",defenseType:"manToMan",q:0
 },overrides);
}
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
test("shooters settle at a stable release spot before the ball leaves their hands across the playbook",()=>{
 const api=engine();
 const playTypes=["pickAndRoll","giveAndGo","offBallScreen","hornsMotion","fiveOutMotion","postUpKick","driveAndKick","backdoorCut","isoDrive"];
 for(const playType of playTypes){
  for(const shot of ["three","jumper","layup"]){
   const p=play({playType,shot,location:"topKey"});
   const setActors=api.formations(game(),1000,.5,p,.70);
   const atSet=setActors.find(a=>a.ti===0&&a.index===p.player);
   const afterRelease=api.formations(game(),1000,.5,p,.94).find(a=>a.ti===0&&a.index===p.player);
   assert.ok(atSet&&afterRelease);
   assert.ok(dist(atSet,afterRelease)<0.001,playType+" "+shot+" should hold a planted release position");
  }
 }
});
test("help defense creates a visible gap between the helper and the original on-ball defender",()=>{
 const api=engine();
 let checked=0;
 for(const defenseType of ["manToMan","twoOneZone"]){
  for(const playType of ["isoDrive","driveAndKick","pickAndRoll","backdoorCut","postUpKick"]){
   const p=play({defenseType,playType,shot:"layup"});
   const actors=api.formations(game(),1000,.5,p,.60);
   const offense=actors.filter(a=>a.ti===0);
   const defense=actors.filter(a=>a.ti===1);
   const ball=offense.find(a=>a.index===p.handler);
   const primary=defense.find(a=>a.index===p.handler);
   const helpers=defense.filter(a=>a.index!==p.handler).sort((a,b)=>dist(a,ball)-dist(b,ball));
   const helper=helpers[0];
   if(ball&&primary&&helper&&dist(helper,ball)<155&&dist(helper,ball)<dist(primary,ball)){
    checked++;
    assert.ok(dist(primary,ball)>=135,defenseType+" "+playType+" primary defender should clear the help lane");
    assert.ok(dist(primary,helper)>=118,defenseType+" "+playType+" defenders should not overlap");
   }
  }
 }
 assert.ok(checked>0,"at least one help rotation should be exercised by the scenarios");
});
test("arena renderer shows a catch and planted set before starting the shooting animation",()=>{
 const html=fs.readFileSync("index.html","utf8");
 assert.match(html,/stage>=\.64&&stage<\.70\)actorAction="receive"/);
 assert.match(html,/stage>=\.70&&stage<\.78\)actorAction="setShot"/);
 assert.match(html,/stage>=\.78\)actorAction=play\.noShot\?"pass":play\.shot/);
 assert.match(html,/kind==="receive"/);
 assert.match(html,/kind==="setShot"/);
 assert.match(html,/shotStart=kind==="freeThrow"\?\.50:\.78/);
 assert.match(html,/a===active&&actorAction!=="setShot"/);
});

test("three-point shots select perimeter-safe plays and never use drive-to-rim choreography",()=>{
 const api=engine();
 const allowed=["offBallScreen","pickAndRoll","driveAndKick","fiveOutMotion","postUpKick","isoDrive","stopAndPop","spotUpShooter"];
 const g=game();
 g.teams[0].players[0].quarters=[{scoringEvents:Array.from({length:12},()=>({shot:"three",points:3,made:true,location:"topKey"}))}];
 const built=api.buildPlays(g).filter(e=>e.team===0&&e.player===0&&e.kind==="possession");
 assert.equal(built.length,12,"all recorded three-point events should become plays");
 assert.deepEqual(Array.from(new Set(built.map(e=>e.playType))).sort(),allowed.slice().sort(),
  "three-point events should rotate only through perimeter-safe actions");
});
test("Spot Up Shooter uses the fixed passer, free-throw-line screen, and three defensive reactions",()=>{
 const api=engine();
 const p=play({team:0,player:2,handler:0,screener:1,shot:"three",location:"leftWing",playType:"spotUpShooter",sequence:7,q:0});
 const actors=api.formations(game(),1000,.1,p,.58);
 const offense=actors.filter(a=>a.ti===0);
 const defense=actors.filter(a=>a.ti===1);
 const passer=offense.find(a=>a.index===0),screen=offense.find(a=>a.index===1),shooter=offense.find(a=>a.index===2);
 const middle=defense.find(a=>a.index===1),shooterDef=defense.find(a=>a.index===2),passerDef=defense.find(a=>a.index===0);
 assert.ok(Math.abs(screen.x-815)<1&&Math.abs(screen.y-337)<1,"screen is at the top of the free-throw line");
 assert.ok(dist(middle,screen)<100,"middle defender runs into the screen");
 assert.ok(shooter&&shooterDef&&passer&&passerDef);
 assert.ok(dist(shooterDef,shooter)<160,"shooter defender steps up to contest");
 assert.ok(dist(passerDef,passer)<100,"passer defender stays attached to player 1");
});
test("curl threes stay outside the arc through the catch, set, and release",()=>{
 const api=engine();
 for(const team of [0,1]){
  for(const location of ["topKey","leftWing","rightWing","leftCorner","rightCorner"]){
   const p=play({shot:"three",playType:"offBallScreen",location,team,handler:1,screener:2,q:0});
   for(const phase of [.30,.45,.55,.64,.70,.78,.94]){
    const actors=api.formations(game(),1000,.5,p,phase);
    const shooter=actors.find(a=>a.ti===team&&a.index===p.player);
    const rimX=team===0?1075:125;
    assert.ok(Math.hypot(rimX-shooter.x,337-shooter.y)>=270,
     "curl three must stay outside the arc at "+location+" phase "+phase);
   }
  }
 }
});
test("screen-curve three catches the pass at the three-point line and never in the paint",()=>{
 const api=engine();
 for(const team of [0,1]){
  for(const location of ["topKey","leftWing","rightWing","leftCorner","rightCorner"]){
   const p=play({shot:"three",playType:"screenCurveThree",location,team,handler:1,screener:2,q:0});
   for(const phase of [.30,.45,.55,.64,.70,.78,.94]){
    const actors=api.formations(game(),1000,.5,p,phase);
    const receiver=actors.find(a=>a.ti===team&&a.index===p.player);
    const rimX=team===0?1075:125;
    assert.ok(Math.hypot(rimX-receiver.x,337-receiver.y)>=270,
     "screen-curve receiver must stay outside the arc at "+location+" phase "+phase);
    if(phase>=.64){
     const targetX=location==="leftCorner"?rimX-(team===0?1:-1)*288:
      location==="rightCorner"?rimX-(team===0?1:-1)*288:
      location==="leftWing"?rimX-(team===0?1:-1)*320:
      location==="rightWing"?rimX-(team===0?1:-1)*320:rimX-(team===0?1:-1)*350;
     const targetY=location==="leftCorner"?465:location==="rightCorner"?209:
      location==="leftWing"?430:location==="rightWing"?244:337;
     assert.ok(Math.hypot(receiver.x-targetX,receiver.y-targetY)<1,
      "receiver should catch and shoot from the designated perimeter spot");
    }
   }
  }
 }
});
test("every perimeter play type releases a three outside the arc",()=>{
 const api=engine();
 for(const team of [0,1]){
  for(const playType of ["offBallScreen","pickAndRoll","driveAndKick","fiveOutMotion","postUpKick","isoDrive"]){
   const p=play({shot:"three",playType,location:"topKey",team,handler:1,screener:2,q:0});
   for(const phase of [.70,.78,.94]){
    const actors=api.formations(game(),1000,.5,p,phase);
    const shooter=actors.find(a=>a.ti===team&&a.index===p.player);
    const rimX=team===0?1075:125;
    assert.ok(Math.hypot(rimX-shooter.x,337-shooter.y)>=270,
     playType+" must release a three outside the arc for team "+team+" at "+phase);
   }
  }
 }
});
test("curl jumpers settle at mid-range while screens remain in the play",()=>{
 const api=engine();
 const p=play({shot:"jumper",playType:"offBallScreen",location:"leftMid",handler:1,screener:2});
 const setup=api.formations(game(),1000,.5,p,.42);
 const set=api.formations(game(),1000,.5,p,.70);
 const release=api.formations(game(),1000,.5,p,.94);
 const shooterAtSet=set.find(a=>a.ti===0&&a.index===0);
 const shooterAtRelease=release.find(a=>a.ti===0&&a.index===0);
 const screener=setup.find(a=>a.ti===0&&a.index===2);
 assert.ok(Math.abs(1075-shooterAtSet.x)>=175&&Math.abs(1075-shooterAtSet.x)<=270,
  "curl jumper should settle in the mid-range, not at the rim or behind the three-point line");
 assert.ok(dist(shooterAtSet,shooterAtRelease)<0.001,"mid-range shooter must stay planted through release");
 assert.ok(screener&&Math.abs(1075-screener.x)<700,"screen action must remain active during the curl");
});
test("screen curls preserve visible separation from the screener for both basket directions",()=>{
 const api=engine();
 for(const team of [0,1]){
  for(const shot of ["three","jumper"]){
   const p=play({team,playType:"offBallScreen",shot,location:"leftWing",handler:1,screener:2,q:0});
   for(const phase of [.30,.42,.50,.58,.64,.70]){
    const actors=api.formations(game(),1000,.5,p,phase);
    const shooter=actors.find(a=>a.ti===team&&a.index===p.player);
    const screener=actors.find(a=>a.ti===team&&a.index===p.screener);
    assert.ok(shooter&&screener,"screen action should retain both shooter and screener");
    assert.ok(dist(shooter,screener)>=58,
     "shooter and screener should remain visibly separated for team "+team+" "+shot+" at "+phase);
   }
  }
 }
});

test("drive-and-kick and post-up kick choose the teammate with the clearest defender separation",()=>{
 const api=engine();
 for(const playType of ["driveAndKick","postUpKick"]){
  const p=play({playType,shot:"three",handler:0,player:1});
  const actors=api.formations(game(),1000,.5,p,.50);
  const offense=actors.filter(a=>a.ti===0);
  const defense=actors.filter(a=>a.ti===1);
  const candidates=offense.filter(a=>a.index!==p.handler);
  const openness=a=>{
   const distances=defense.map(d=>dist(a,d));
   return Math.min(...distances)-distances.filter(value=>value<170).length*58;
  };
  const expected=candidates.slice().sort((a,b)=>openness(b)-openness(a))[0];
  assert.equal(p.player,expected.index,"kick-out should select the receiver with the greatest nearest-defender separation");
  assert.equal(p.kickoutTargetSelected,true);
 }
});
test("drive and cut actions remain available for rim finishes",()=>{
 const api=engine();
 const drive=play({shot:"layup",playType:"backdoorCut",handler:1,screener:2});
 const before=api.formations(game(),1000,.5,drive,.38).find(a=>a.ti===0&&a.index===0);
 const finish=api.formations(game(),1000,.5,drive,.94).find(a=>a.ti===0&&a.index===0);
 assert.ok(Math.abs(1075-finish.x)<Math.abs(1075-before.x),"backdoor cutter should still attack the rim on a layup");
});

test("official box score uses compact player column and equal-width stat columns",()=>{
 const html=fs.readFileSync("index.html","utf8");
 assert.match(html,/#ccArenaBoxScore table\{\s*width:520px;\s*min-width:520px;/);
 assert.match(html,/<col style="width:20%"><col style="width:8\.888%">(?:<col style="width:8\.888%">){8}/);
});

test("drive-and-kick catches and releases a mid-range jumper, while pick-and-roll finishes at the rim",()=>{
 const api=engine();
 for(const team of [0,1]){
  const rimX=team===0?1075:125;
  const drive=play({team,playType:"driveAndKick",shot:"layup",location:"paint",handler:1,screener:2});
  for(const phase of [.68,.70,.78,.94]){
   const finisher=api.formations(game(),1000,.5,drive,phase).find(a=>a.ti===team&&a.index===0);
   assert.ok(Math.abs(rimX-finisher.x)<=90&&Math.abs(finisher.y-337)<=8,
    "drive-ending play must send its scorer to the rim for team "+team+" at "+phase);
  }
  const kick=play({team,playType:"driveAndKick",shot:"three",location:"topKey",handler:1,screener:2});
  for(const phase of [.68,.70,.78,.94]){
   const driver=api.formations(game(),1000,.5,kick,phase).find(a=>a.ti===team&&a.index===1);
   const receiver=api.formations(game(),1000,.5,kick,phase).find(a=>a.ti===team&&a.index===kick.player);
   assert.ok(Math.abs(rimX-driver.x)<=155&&Math.abs(driver.y-337)<=30,
    "three-point drive must attack the paint before the kick-out");
   assert.ok(Math.abs(rimX-receiver.x)>=270,
    "three-point receiver must remain outside the arc");
  }
  const finish=play({team,playType:"pickAndRoll",shot:"layup",location:"topKey",handler:1,screener:2});
  for(const phase of [.68,.70,.78,.94]){
   const shooter=api.formations(game(),1000,.5,finish,phase).find(a=>a.ti===team&&a.index===0);
   assert.ok(Math.abs(rimX-shooter.x)<=90&&Math.abs(shooter.y-337)<=8,
    "pick-and-roll finisher must catch and finish at the rim for team "+team+" at "+phase);
  }
  const perimeter=play({team,playType:"pickAndRoll",shot:"three",location:"topKey",handler:1,screener:2});
  const three=api.formations(game(),1000,.5,perimeter,.94).find(a=>a.ti===team&&a.index===0);
  assert.ok(Math.abs(rimX-three.x)>=270,
   "pick-and-roll perimeter three should remain outside the arc");
 }
});

test("three-point catch and release spots clear the arc with controlled depth",()=>{
 const api=engine();
 const expected={leftCorner:288,rightCorner:288,leftWing:320,rightWing:320,topKey:350};
 for(const team of [0,1]){
  const rimX=team===0?1075:125;
  for(const location of Object.keys(expected)){
   for(const playType of ["offBallScreen","pickAndRoll","driveAndKick","fiveOutMotion"]){
    const p=play({team,shot:"three",location,playType,handler:1,screener:2,q:0});
    for(const phase of [.68,.70,.78,.94]){
     const shooter=api.formations(game(),1000,.5,p,phase).find(a=>a.ti===team&&a.index===0);
     const distance=Math.hypot(rimX-shooter.x,337-shooter.y);
     assert.ok(distance>=280,playType+" "+location+" must leave visible room behind the arc");
     assert.ok(distance<=355,playType+" "+location+" must not drift excessively deep");
     assert.ok(Math.abs(Math.abs(rimX-shooter.x)-expected[location])<1,playType+" "+location+" should use its calibrated horizontal depth");
    }
   }
  }
 }
});


test("quarter scoring events are scheduled toward each player's generated scoring target without changing attribution",()=>{
 const api=engine(),g=game();
 g.teams[0].players.forEach((p,i)=>p.quarters=[{scoringEvents:Array.from({length:[4,2,1][i]},()=>({type:"fieldGoal",shot:"jumper",points:2,made:true}))}]);
 const built=api.buildPlays(g).filter(e=>e.team===0&&e.kind==="possession");
 assert.deepEqual(Array.from(built.slice(0,3),e=>e.player),[0,1,2],
  "players with less progress toward their own generated totals should get earlier opportunities");
 assert.deepEqual(g.teams[0].players.map(p=>p.quarters[0].scoringEvents.reduce((n,e)=>n+e.points,0)),[8,4,2],
  "the scheduling layer must not move or rewrite official scoring events");
 assert.equal(built.length,7,"every original scoring event must remain in the arena timeline");
});
test("screeners hold a staggered planted body position while the shooter curls and sets",()=>{
 const api=engine(),p=play({playType:"offBallScreen",shot:"jumper",location:"leftMid",handler:1,screener:2,sequence:1});
 const setup=api.formations(game(),1000,.5,p,.42);
 const curl=api.formations(game(),1000,.5,p,.50);
 const shooter=setup.find(a=>a.ti===0&&a.index===p.player);
 const screenSetup=setup.find(a=>a.ti===0&&a.index===p.screener);
 const screenCurl=curl.find(a=>a.ti===0&&a.index===p.screener);
 assert.ok(shooter&&screenSetup&&screenCurl);
 assert.ok(dist(shooter,screenSetup)>=58,"the screener and cutter must have visible body separation");
 assert.ok(Math.abs(screenCurl.y-screenSetup.y)>=5,"the screener should angle/stagger rather than overlap the cutter's path");
 const release=api.formations(game(),1000,.5,p,.94).find(a=>a.ti===0&&a.index===p.player);
 const set=api.formations(game(),1000,.5,p,.70).find(a=>a.ti===0&&a.index===p.player);
 assert.ok(dist(release,set)<0.001,"the shooter must remain planted through the release");
});


test("made baskets insert a visual inbound for the opponent without changing scoring totals",()=>{
 const api=engine(),g=game();
 g.teams[0].players[0].quarters=[{scoringEvents:[{type:"fieldGoal",shot:"jumper",points:2,made:true}]}];
 const events=api.buildPlays(g);
 const score=events.find(e=>e.kind==="possession"&&e.team===0);
 const inbound=events.find(e=>e.kind==="inbound");
 assert.ok(score&&inbound,"a made basket should be followed by an inbound transition");
 assert.equal(inbound.team,1,"the team that conceded the basket should inbound");
 assert.equal(inbound.receiverTarget,1,"the receiver should be a different player from the inbounder");
 assert.equal(inbound.scoredByTeam,0);
 assert.equal(g.teams[0].players[0].quarters[0].scoringEvents[0].points,2,
  "visual inbound must not rewrite official scoring");
});

test("two-shot free throws create one inbound only after the final made attempt",()=>{
 const api=engine(),g=game();
 g.teams[0].players[0].quarters=[{scoringEvents:[
  {type:"freeThrow",shot:"freeThrow",points:1,made:true,attempt:1,trip:"trip-a"},
  {type:"freeThrow",shot:"freeThrow",points:1,made:true,attempt:2,trip:"trip-a"}
 ]}];
 const events=api.buildPlays(g);
 const inbounds=events.filter(e=>e.kind==="inbound");
 assert.equal(inbounds.length,1,"the first made attempt must not trigger an inbound");
 assert.equal(inbounds[0].scoredSequence,1,"the inbound must follow the final free throw");
});

test("inbound pass targets the receiver's moving catch point",()=>{
 const html=fs.readFileSync("index.html","utf8");
 assert.match(html,/var catchX=inboundCourt\+\(-inboundDir\)\*42/);
 assert.match(html,/bx=inboundBase\+\(catchX-inboundBase\)\*passEase/);
 assert.match(html,/by=390\+\(catchY-390\)\*passEase/);
});

test("inbounding team gets a non-scoring half-court setup when it has no queued shot event",()=>{
 const api=engine(),g=game();
 g.teams[0].players[0].quarters=[{scoringEvents:[
  {type:"fieldGoal",shot:"jumper",points:2,made:true}
 ]}];
 const events=api.buildPlays(g);
 const inboundIndex=events.findIndex(e=>e.kind==="inbound"&&e.team===1);
 assert.ok(inboundIndex>=0,"the team that conceded the basket should inbound");
 const setup=events[inboundIndex+1];
 assert.ok(setup&&setup.team===1&&setup.kind==="possession",
  "the inbounding team must keep the ball for its own play");
 assert.equal(setup.visualOnly,true);
 assert.equal(setup.noShot,true);
 assert.equal(setup.points,0);
 assert.equal(g.teams[0].players[0].quarters[0].scoringEvents[0].points,2,
  "the setup must not create or alter official scoring");
});
