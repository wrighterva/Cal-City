"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("function assignGameAssists(teamGame,teamIndex){");
const end=html.indexOf("\nfunction playGame",start);
assert.ok(start>=0&&end>start,"assist attribution helper must exist");
const assistSource=html.slice(start,end);
function player(name,events=[]){return{name,assists:0,quarters:[{assists:0,scoringEvents:events}],overtime:[]};}
test("only made field goals in passing plays earn one assist for a teammate",()=>{
 const madePass={type:"fieldGoal",shot:"three",made:true,points:3};
 const missed={type:"fieldGoal",shot:"layup",made:false,points:0};
 const freeThrow={type:"freeThrow",shot:"freeThrow",made:true,points:1};
 const secondMadePass={type:"fieldGoal",shot:"layup",made:true,points:2};
 const isolation={type:"fieldGoal",shot:"layup",made:true,points:2};
 const A={players:[
  player("A1",[madePass,missed,freeThrow,secondMadePass,isolation]),
  player("A2"),player("A3")
 ]};
 vm.runInNewContext(assistSource+"\nassignGameAssists(A,0);",{A});
 assert.equal(madePass.assistByIndex,1);
 assert.equal(secondMadePass.assistByIndex,2);
 assert.equal(isolation.assistByIndex,undefined);
 assert.equal(missed.assistByIndex,undefined);
 assert.equal(freeThrow.assistByIndex,undefined);
 assert.equal(A.players[0].assists,0);
 assert.equal(A.players[1].assists,1);
 assert.equal(A.players[2].assists,1);
 assert.equal(A.players[0].quarters[0].assists,0);
 assert.equal(A.players[1].quarters[0].assists,1);
 assert.equal(A.players[2].quarters[0].assists,1);
});
test("arena passing play uses the official assist recipient as its handler",()=>{
 const playsContext={window:{}};
 vm.runInNewContext(fs.readFileSync("plays.js","utf8"),playsContext);
 const makePlayer=(name,events)=>({name,quarters:[{scoringEvents:events}],overtime:[]});
 const data={teams:[
  {players:[
   makePlayer("A1",[{type:"fieldGoal",shot:"three",made:true,points:3,assistByIndex:2,assistBy:"A3"}]),
   makePlayer("A2",[]),makePlayer("A3",[])
  ]},
  {players:[makePlayer("B1",[]),makePlayer("B2",[]),makePlayer("B3",[])]}
 ]};
 const event=playsContext.window.CalCityPlays.buildPlays(data).find(x=>x.team===0&&x.kind==="possession");
 assert.equal(event.handler,2);
 assert.equal(event.assistByIndex,2);
 assert.equal(event.assistBy,"A3");
});

test("drive-and-kick threes credit the handler, while drive finishes do not create a kick-out assist",()=>{
 const filler=()=>({type:"fieldGoal",shot:"jumper",made:false,points:0});
 const prefix=Array.from({length:6},filler);
 const driveFinish={type:"fieldGoal",shot:"layup",made:true,points:2};
 const driveGame={players:[player("A1",prefix.concat([driveFinish])),player("A2"),player("A3")]};
 vm.runInNewContext(assistSource+"\nassignGameAssists(A,0);",{A:driveGame});
 assert.equal(driveFinish.assistByIndex,undefined,"a self-driven rim finish should not be credited as a kick-out assist");
 const kickOutThree={type:"fieldGoal",shot:"three",made:true,points:3};
 const kickGame={players:[player("A1",prefix.concat([kickOutThree])),player("A2"),player("A3")]};
 vm.runInNewContext(assistSource+"\nassignGameAssists(A,0);",{A:kickGame});
 assert.equal(kickOutThree.assistByIndex,1,"a made drive-and-kick three should credit the actual handler selected by the play engine");
 assert.equal(kickGame.players[1].assists,1);
});


test("career profiles and record books expose official assist totals and leaders",()=>{
 assert.match(html,/careerAssists/);
 assert.match(html,/AST\/G/);
 assert.match(html,/<th>AST<\\/th><th>AST\/G<\\/th>/);
 assert.match(html,/All-Time Assists Leaders/);
 assert.match(html,/Assist Leaders/);
});
