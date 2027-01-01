"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
function loadRenderer(){
 const start=html.indexOf("function renderBox(data,plays,progress){");
 const end=html.indexOf("\nfunction setSkipEnabled(on){",start);
 assert.ok(start>=0&&end>start,"arena box-score renderer must exist");
 const context={box:{innerHTML:""},safe:v=>String(v==null?"":v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))};
 vm.runInNewContext(html.slice(start,end)+"\nthis.renderBox=renderBox;",context);
 return context;
}
function teams(){
 const players=()=>Array.from({length:3},(_,i)=>({name:"Player "+i,pts:0,rebs:0,assists:0,steals:0,blocks:0,turnovers:0,fgm:0,fga:0,tpm:0,tpa:0,ftm:0,fta:0}));
 return [{name:"Lions",players:players()},{name:"Rims",players:players()}];
}
test("live official box score credits steals and blocks to the actual defender",()=>{
 const c=loadRenderer(),data={teams:teams(),stage:"Regular Season"};
 const plays=[
  {q:0,localTime:.25,team:0,player:0,kind:"possession",blocked:true,blockedByIndex:2},
  {q:0,localTime:.40,team:0,player:1,kind:"turnover",stolen:true,stolenByIndex:1}
 ];
 c.renderBox(data,plays,.5);
 assert.match(c.box.innerHTML,/<th>STL<\/th><th>BLK<\/th>/);
 assert.match(c.box.innerHTML,/<td>Player 1<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>0<\/td>/);
 assert.match(c.box.innerHTML,/<td>Player 2<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>0<\/td>/);
});
test("final official box score uses the saved player steals and blocks totals",()=>{
 const c=loadRenderer(),data={teams:teams(),stage:"Regular Season"};
 data.teams[1].players[0].steals=3;data.teams[1].players[2].blocks=2;
 c.renderBox(data,[],1);
 assert.match(c.box.innerHTML,/<td>Player 0<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>3<\/td><td>0<\/td>/);
 assert.match(c.box.innerHTML,/<td>Player 2<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>2<\/td>/);
});
test("official box score includes live turnovers",()=>{
 const c=loadRenderer(),data={teams:teams()},plays=[{q:0,localTime:.25,team:0,player:1,kind:"turnover",stolen:true,stolenByIndex:2},{q:0,localTime:.50,team:1,player:0,kind:"turnover"}];
 c.renderBox(data,plays,.75);assert.ok(c.box.innerHTML.includes("<th>TO</th>"));
});
test("a steal gives the ball-handler a turnover and the defender a steal in the live box score",()=>{
 const c=loadRenderer(),data={teams:teams(),stage:"Regular Season"};
 const plays=[{q:0,localTime:.25,team:0,player:1,kind:"possession",scoringType:"fieldGoal",cancelled:true,stolen:true,stolenByIndex:2,made:false,points:0}];
 c.renderBox(data,plays,.5);
 assert.match(c.box.innerHTML,/<td>Player 1<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>0\/0<\/td>/);
 assert.match(c.box.innerHTML,/<td>Player 2<\/td><td>0<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>0<\/td><td>0<\/td>/);
});
test("final official box score uses saved player turnover totals",()=>{
 const c=loadRenderer(),data={teams:teams()};data.teams[0].players[2].turnovers=4;c.renderBox(data,[],1);
 assert.ok(c.box.innerHTML.includes("<td>Player 2</td><td>0</td><td>0</td><td>0</td><td>0</td><td>0</td><td>4</td>"));
});
test("arena refresh recovery stores and restores the pending replay without starting a new game",()=>{
 assert.match(html,/calcity_arena_pending_replay_v1/);
 assert.match(html,/window\.addEventListener\("pagehide"/);
 assert.match(html,/Restored the interrupted game replay/);
 assert.match(html,/animate\(savedReplay\.data,savedReplay\.elapsed\)/);
});
test("championship history is a centered prestige tab separate from statistical record buttons",()=>{
 assert.match(html,/<div class="record-special-tabs"><button class="goodbtn" id="recordTabChamps" type="button">🏆 CHAMPIONSHIPS<\/button><\/div>/);
 const heading=html.indexOf('<h2>📚 Cal City Records</h2>');
 const champs=html.indexOf('id="recordTabChamps"');
 const grid=html.indexOf('<div class="record-tabs">');
 assert.ok(heading>=0&&champs>heading&&grid>champs,"championships section must sit directly below the Records heading and above statistical tabs");
 assert.match(html,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
 assert.match(html,/\.record-tabs button\{\s*width:100%;\s*min-width:0;/);
});
test("arena box score credits live and final assists to the official passer",()=>{
 const c=loadRenderer(),data={teams:teams(),stage:"Regular Season"};
 c.renderBox(data,[{q:0,localTime:.25,team:0,player:0,kind:"possession",scoringType:"fieldGoal",made:true,assistByIndex:2}],.5);
 assert.match(c.box.innerHTML,/<td>Player 2<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>0<\/td>/);
 data.teams[0].players[1].assists=2;
 c.renderBox(data,[],1);
 assert.match(c.box.innerHTML,/<td>Player 1<\/td><td>0<\/td><td>0<\/td><td>2<\/td><td>0<\/td>/);
});

test("career statistics keep assists aligned with evenly spaced career and season columns",()=>{
 assert.match(html,/Career Averages[\s\S]*?<th[^>]*>AST\/G<\/th>/);
 assert.match(html,/<table id="playerCareerSeasonTable"[^>]*style="width:900px;min-width:900px;table-layout:fixed/);
 assert.match(html,/<colgroup><col style="width:7%"><col style="width:13%"><col style="width:20%">(?:<col style="width:5%">){12}<\/colgroup><tr><th>Season<\/th><th>Team<\/th><th>Awards<\/th><th>GP<\/th><th>PTS\/G<\/th><th>REB\/G<\/th><th>AST<\/th><th>AST\/G<\/th>/);
 assert.match(html,/#playerCareerSeasonTable th,#playerCareerSeasonTable td\{[^}]*text-align:center/);
 assert.match(html,/\["Scoring Title","Rebound Title","3PT Title","Steals Title","Blocks Title","Offensive Player of the Year","Defensive Player of the Year"\]\.indexOf\(category\)>=0/);
 assert.match(html,/var awardLabels=\{\s*"Scoring Title"/);
 assert.match(html,/"Offensive Player of the Year":"🏆 OPOY"/);
 assert.match(html,/"Defensive Player of the Year":"🛡️ DPOY"/);
 assert.match(html,/<th>Player<\/th><th>PTS<\/th><th>REB<\/th><th>AST<\/th><th>STL<\/th><th>BLK<\/th><th>TO<\/th>/);
});
