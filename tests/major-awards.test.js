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
function calculate(state){vm.runInNewContext(awardSource+"\nrecordSeasonMajorAwards(1);",{state,document:{addEventListener(){}}});return state.individualSeasonAwards;}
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
 assert.equal(defense.score,27.9);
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

test("game-three popup shows winner and runner-up stats without scoring math or recording runner-ups",()=>{
 const games=[0,1,2].map(()=>makeGame("Regular Season",[
  {...makePlayer("Alpha",{points:20,rebounds:2,assists:5,steals:1,blocks:1}),ftm:8,fta:10,tpm:4,tpa:10},
  {...makePlayer("Beta",{points:10,rebounds:3,assists:3,steals:3,blocks:3}),ftm:7,fta:10,tpm:3,tpa:10}
 ]));
 const state=awardState(games);state.year=1;
 const body={innerHTML:""},modal={style:{display:"none"}};
 const context={state,document:{addEventListener(){},getElementById:id=>id==="seasonMajorAwardsBody"?body:id==="seasonMajorAwardsModal"?modal:null}};
 vm.runInNewContext(awardSource+"\nrecordSeasonMajorAwards(1);\nshowSeasonMajorAwardsPopup();",context);
 assert.equal(modal.style.display,"flex");
 assert.match(body.innerHTML,/Alpha/);
 assert.match(body.innerHTML,/Beta/);
 assert.match(body.innerHTML,/Runner-up: Beta/);
 assert.match(body.innerHTML,/Runner-up: Alpha/);
 assert.match(body.innerHTML,/PTS 60 · REB 6 · AST 15/);
 assert.match(body.innerHTML,/STL 9 · BLK 9 · REB 9/);
 assert.doesNotMatch(body.innerHTML,/×|shooting bonuses|pts/);
 const offense=state.individualSeasonAwards.filter(a=>a.category==="Offensive Player of the Year");
 const defense=state.individualSeasonAwards.filter(a=>a.category==="Defensive Player of the Year");
 assert.equal(offense.length,1);
 assert.equal(offense[0].player,"Alpha");
 assert.equal(defense.length,1);
 assert.equal(defense[0].player,"Beta");
 assert.equal(state.majorAwardPopupRunnersUp["Offensive Player of the Year"][0].player,"Beta");
 assert.equal(state.majorAwardPopupRunnersUp["Defensive Player of the Year"][0].player,"Alpha");
 assert.equal("score" in state.majorAwardPopupRunnersUp["Offensive Player of the Year"][0],false);
});
test("major award popup is triggered after the third regular-season game",()=>{
 const start=html.indexOf("function playNextGame(){");
 const flow=html.slice(start,html.indexOf("\nfunction renderGameResult",start));
 assert.match(flow,/if\(state\.regularGameIndex>=3\)\{recordSeasonMajorAwards\(Number\(state\.year\)\|\|0\);finishRegularSeason\(\);\}/);
 assert.match(flow,/if\(stage==="Regular Season"&&Number\(state\.regularGameIndex\)>=3\)showSeasonMajorAwardsPopup\(\);/);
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
 const winner=awards.find(a=>a.category==="Offensive Player of the Year"&&a.player==="Round Two FT");
 assert.ok(winner,"the player winning the second FT% round and both 3P% rounds should win OPOY");
 assert.equal(winner.ftBonus,3);
 assert.equal(winner.threeBonus,6);
 assert.equal(winner.ftRoundWins,1);
 assert.equal(winner.threeRoundWins,2);
});

test("season awards close button uses the scoped delegated handler",()=>{
 const button=html.match(/<button[^>]*id="seasonMajorAwardsClose"[^>]*>/);
 assert.ok(button);
 assert.doesNotMatch(button[0],/onclick=/i);
 assert.match(html,/document\.addEventListener\("click",function\(event\)\{/);
 assert.match(html,/closest\("#seasonMajorAwardsClose"\)/);
 assert.match(html,/closeSeasonMajorAwardsPopup\(\);/);
});

test("OPOY and DPOY record panels show award winners and stats without descriptions or score breakdown",()=>{
 const start=html.indexOf("function majorSeasonAwardPanel(id,title,category){");
 const end=html.indexOf("\nfunction seasonAwardPanel(",start);
 const panel=html.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.equal(panel.includes("Calculated from the first three regular-season games"),false);
 assert.equal(panel.includes("Score breakdown"),false);
 assert.equal(panel.includes("<th>Score</th>"),false);
 for(const stat of ["PTS","REB","AST","STL","BLK","FT%","3P%","Team(s)"]) assert.equal(panel.includes("<th>"+stat+"</th>"),true);
 assert.equal(panel.includes("a.score??a.value??0"),false);
});
