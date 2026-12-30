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
   const atSet=api.formations(game(),1000,.5,p,.68).find(a=>a.ti===0&&a.index===0);
   const afterRelease=api.formations(game(),1000,.5,p,.94).find(a=>a.ti===0&&a.index===0);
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
 assert.match(html,/stage>=\.78\)actorAction=play\.shot/);
 assert.match(html,/kind==="receive"/);
 assert.match(html,/kind==="setShot"/);
 assert.match(html,/shotStart=kind==="freeThrow"\?\.50:\.78/);
 assert.match(html,/a===active&&actorAction!=="setShot"/);
});

test("official box score uses compact player column and equal-width stat columns",()=>{
 const html=fs.readFileSync("index.html","utf8");
 assert.match(html,/#ccArenaBoxScore table\\{\\s*width:520px;\\s*min-width:520px;/);
 assert.match(html,/<col style="width:22%"><col style="width:9\\.75%">(?:<col style="width:9\\.75%">){7}/);
});
