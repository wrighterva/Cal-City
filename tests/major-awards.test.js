"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("function recordSeasonMajorAwards(season){");
const end=html.indexOf("\nfunction finishSeason",start);
assert.ok(start>=0&&end>start,"major season award calculator must exist");
const awardSource=html.slice(start,end);
function makeGame(stage,players){return{year:1,stage,playerGameStats:players};}
function makePlayer(name,stats){return{name,team:"Lions",points:stats.points||0,rebounds:stats.rebounds||0,assists:stats.assists||0,steals:stats.steals||0,blocks:stats.blocks||0};}
function awardState(games){return{individualSeasonAwards:[],records:{gameRecords:games}};}
function calculate(state){vm.runInNewContext(awardSource+"\nrecordSeasonMajorAwards(1);",{state});return state.individualSeasonAwards;}
test("major awards use only the first three regular-season games and exclude playoffs and championship",()=>{
 const regular=[
  makeGame("Regular Season",[makePlayer("Alpha",{points:10,rebounds:2,assists:3,steals:1,blocks:1}),makePlayer("Beta",{points:9,rebounds:3,assists:2,steals:2,blocks:1})]),
  makeGame("Regular Season",[makePlayer("Alpha",{points:10,rebounds:2,assists:3,steals:1,blocks:1}),makePlayer("Beta",{points:9,rebounds:3,assists:2,steals:2,blocks:1})]),
  makeGame("Regular Season",[makePlayer("Alpha",{points:10,rebounds:2,assists:3,steals:1,blocks:1}),makePlayer("Beta",{points:9,rebounds:3,assists:2,steals:2,blocks:1})])
 ];
 const postseason=[
  makeGame("Semifinal",[makePlayer("Beta",{points:100,rebounds:100,assists:100,steals:100,blocks:100})]),
  makeGame("Championship",[makePlayer("Beta",{points:100,rebounds:100,assists:100,steals:100,blocks:100})])
 ];
 const awards=calculate(awardState(regular.concat(postseason)));
 const offense=awards.find(a=>a.category==="Offensive Player of the Year");
 const defense=awards.find(a=>a.category==="Defensive Player of the Year");
 assert.equal(offense.player,"Alpha");
 assert.equal(offense.score,53.4);
 assert.equal(offense.gamesCounted,3);
 assert.equal(defense.player,"Beta");
 assert.equal(defense.score,36);
 assert.equal(defense.steals,6);
 assert.equal(defense.blocks,3);
 assert.equal(defense.rebounds,9);
 assert.equal(defense.gamesCounted,3);
});
test("each award requires production in all three of its qualifying statistics",()=>{
 const games=[0,1,2].map(()=>makeGame("Regular Season",[
  makePlayer("No Assists",{points:50,rebounds:20,assists:0,steals:0,blocks:0}),
  makePlayer("No Blocks",{points:1,rebounds:1,assists:1,steals:5,blocks:0}),
  makePlayer("Eligible",{points:2,rebounds:2,assists:2,steals:1,blocks:1})
 ]));
 const awards=calculate(awardState(games));
 assert.equal(awards.find(a=>a.category==="Offensive Player of the Year").player,"Eligible");
 assert.equal(awards.find(a=>a.category==="Defensive Player of the Year").player,"Eligible");
});
test("OPOY adds free-throw and three-point percentage bonuses from the same three regular-season games",()=>{
 const games=[0,1,2].map(()=>makeGame("Regular Season",[
  {...makePlayer("Efficient",{points:10,rebounds:2,assists:3}),ftm:8,fta:10,tpm:5,tpa:10},
  {...makePlayer("Less Efficient",{points:10,rebounds:2,assists:3}),ftm:5,fta:10,tpm:2,tpa:10}
 ]));
 const awards=calculate(awardState(games));
 const offense=awards.find(a=>a.category==="Offensive Player of the Year");
 assert.equal(offense.player,"Efficient");
 assert.equal(offense.ftPct,80);
 assert.equal(offense.threePct,50);
 assert.equal(offense.score,65.4);
 assert.equal(offense.ftBonus,6);
 assert.equal(offense.threeBonus,6);
});
test("OPOY and DPOY labels are short while award categories remain distinct",()=>{
 assert.match(html,/id="recordTabOffensivePlayer"[^>]*>OPOY</);
 assert.match(html,/id="recordTabDefensivePlayer"[^>]*>DPOY</);
 assert.match(html,/majorSeasonAwardPanel\("recordOffensivePlayer","OPOY","Offensive Player of the Year"\)/);
 assert.match(html,/majorSeasonAwardPanel\("recordDefensivePlayer","DPOY","Defensive Player of the Year"\)/);
});
test("major season awards are not created until all three regular-season games are recorded",()=>{
 const games=[0,1].map(()=>makeGame("Regular Season",[makePlayer("Player",{points:10,rebounds:2,assists:1,steals:1,blocks:1})]));
 assert.deepEqual(calculate(awardState(games)),[]);
});

test("OPOY awards FT% and 3P% bonuses independently after each player's first and second game",()=>{
 const games=[
  makeGame("Regular Season",[
   {...makePlayer("Round One FT",{points:10,rebounds:2,assists:1}),ftm:9,fta:10,tpm:3,tpa:10},
   {...makePlayer("Round Two FT",{points:10,rebounds:2,assists:1}),ftm:8,fta:10,tpm:4,tpa:10}
  ]),
  makeGame("Regular Season",[
   {...makePlayer("Round One FT",{points:10,rebounds:2,assists:1}),ftm:6,fta:10,tpm:4,tpa:10},
   {...makePlayer("Round Two FT",{points:10,rebounds:2,assists:1}),ftm:10,fta:10,tpm:6,tpa:10}
  ]),
  makeGame("Regular Season",[])
 ];
 const awards=calculate(awardState(games));
 const winner=awards.find(a=>a.category==="Offensive Player of the Year"&&a.player==="Round One FT");
 const runner=awards.find(a=>a.category==="Offensive Player of the Year"&&a.player==="Round Two FT");
 assert.equal(winner.ftBonus,3);
 assert.equal(winner.threeBonus,0);
 assert.equal(winner.ftRoundWins,1);
 assert.equal(runner.ftBonus,3);
 assert.equal(runner.threeBonus,6);
 assert.equal(runner.ftRoundWins,1);
 assert.equal(runner.threeRoundWins,2);
});
