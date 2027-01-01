"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("defense.js","utf8");
function load(random){
 const context={Math:Object.create(Math)};
 context.Math.random=random||(()=>0.999);
 vm.runInNewContext(source,context);
 return context.CalCityDefense;
}
function player(name,events){
 const shots=events.filter(e=>e.type==="fieldGoal");
 const freeThrows=events.filter(e=>e.type==="freeThrow");
 const points=events.reduce((n,e)=>n+(Number(e.points)||0),0);
 const fgm=shots.filter(e=>e.made===true).length;
 const tpa=shots.filter(e=>e.shot==="three"||e.three===true).length;
 const tpm=shots.filter(e=>(e.shot==="three"||e.three===true)&&e.made===true).length;
 const ftm=freeThrows.filter(e=>e.made===true).length;
 const period={pts:points,fga:shots.length,fgm,tpa,tpm,fta:freeThrows.length,ftm,scoringEvents:events};
 return{name,pts:points,fga:shots.length,fgm,tpa,tpm,fta:freeThrows.length,ftm,quarters:[period],overtime:[]};
}
test("award bonuses accumulate by category, respect fractional shared credits, and cap at four",()=>{
 const d=load(),awards=[
  {category:"Steals Title",player:"A",credit:1},
  {category:"Steals Title",player:"A",credit:1},
  {category:"Steals Title",player:"A",credit:1},
  {category:"Steals Title",player:"A",credit:1},
  {category:"Blocks Title",player:"A",credit:.5},
  {category:"Blocks Title",player:"A",credit:0}
 ];
 assert.equal(d.awardBonus(awards,"Steals Title","A"),4);
 assert.equal(d.awardBonus(awards,"Blocks Title","A"),.5);
 assert.equal(d.awardBonus(awards,"Blocks Title","B"),0);
 assert.equal(d.awardBonus(awards,"MVP","A"),0);
});
test("defense initializes official defensive statistics without changing made shots when no event triggers",()=>{
 const d=load(),a={team:"A",players:[player("A1",[{type:"fieldGoal",shot:"layup",made:true,points:2}])]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{steals:0,blocks:0,turnovers:0});
 assert.equal(a.players[0].pts,2);
 assert.equal(a.players[0].quarters[0].scoringEvents.length,1);
 assert.equal(b.players[0].steals,0);
});
test("a forced steal records a steal and turnover without deleting the shot record",()=>{
 const values=[0,0.99],d=load(()=>values.length?values.shift():0.99),offense=player("A1",[{type:"fieldGoal",shot:"layup",made:true,points:2}]),defenseEvent={type:"ballHandling"};
 offense.quarters[0].defensiveEvents=[defenseEvent];
 const a={team:"A",players:[offense]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,1);assert.equal(result.turnovers,1);
 assert.equal(a.players[0].fga,1);assert.equal(a.players[0].pts,2);assert.equal(a.players[0].turnovers,1);
 assert.equal(b.players[0].steals,1);
});
test("a forced block turns a made basket into a miss and records a block",()=>{
 const d=load(()=>0);
 const a={team:"A",players:[player("A1",[{type:"fieldGoal",shot:"layup",made:true,points:2}])]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.blocks,1);assert.equal(a.players[0].pts,0);
 assert.equal(a.players[0].fgm,0);assert.equal(a.players[0].fga,1);
 assert.equal(a.players[0].quarters[0].scoringEvents[0].blocked,true);
 assert.equal(b.players[0].blocks,1);
});
test("field-goal attempts are never treated as steal or turnover opportunities",()=>{
 const d=load(()=>0.99),a={team:"A",players:[player("A1",[{type:"fieldGoal",shot:"layup",made:true,points:2}])]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,0);assert.equal(result.turnovers,0);
 assert.equal(a.players[0].pts,2);assert.equal(a.players[0].fga,1);
});
test("defensive-only periods resolve even when no scoringEvents array exists",()=>{
 const d=load(()=>0),offense={name:"A1",pts:0,quarters:[{defensiveEvents:[{type:"ballHandling"}]}],overtime:[]};
 const a={team:"A",players:[offense]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,1);assert.equal(offense.turnovers,1);
 assert.equal(b.players[0].steals,1);
});
test("defender-caused ball-handling turnover is credited as a steal",()=>{
 const values=[0.03,0],d=load(()=>values.length?values.shift():0.99),offense=player("A1",[]);
 offense.quarters[0].defensiveEvents=[{type:"ballHandling"}];
 const a={team:"A",players:[offense]},b={team:"B",players:[player("B1",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,1);assert.equal(result.turnovers,1);
 assert.equal(offense.turnovers,1);assert.equal(b.players[0].steals,1);
 const event=offense.quarters[0].defensiveEvents[0];
 assert.equal(event.stolen,true);assert.equal(event.turnover,true);assert.equal(event.stolenBy,"B1");assert.equal(event.stolenByIndex,0);
 assert.equal(offense.quarters[0].turnovers,1);
 assert.equal(offense.turnovers,1);
});
test("assigned matchup defender is the primary steal candidate",()=>{
 const values=[0],d=load(()=>values.length?values.shift():0.99);
 const event={type:"ballHandling",defenderIndex:2};
 const offense=player("A1",[]);
 offense.quarters[0].defensiveEvents=[event];
 const a={team:"A",players:[offense]};
 const b={team:"B",players:[player("B1",[]),player("B2",[]),player("B3",[])]};
 const result=d.resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,1);
 assert.equal(b.players[0].steals,0);
 assert.equal(b.players[1].steals,0);
 assert.equal(b.players[2].steals,1);
});
test("a steal is a separate ball-handling event and does not cancel a valid basket or And-1",()=>{
 const basket={type:"fieldGoal",shot:"layup",made:true,points:2,andOne:true,andOneId:"and1-A"};
 const bonus={type:"freeThrow",shot:"freeThrow",made:true,points:1,attempt:1,trip:"and1-A",andOne:true,andOneId:"and1-A"};
 const offense=player("A1",[basket,bonus]);
 offense.quarters[0].defensiveEvents=[{type:"ballHandling"}];
 const a={team:"A",players:[offense]},b={team:"B",players:[player("B1",[])]};
 const values=[0,0.99];
 const result=load(()=>values.length?values.shift():0.99).resolveGameDefense(a,b,{awards:[]});
 assert.equal(result.steals,1);assert.equal(offense.pts,3);
 assert.equal(offense.fga,1);assert.equal(offense.fta,1);assert.equal(offense.ftm,1);
 assert.equal(basket.cancelled,undefined);assert.equal(bonus.cancelled,undefined);
});
test("incremental defense resolves only the new event without erasing earlier totals",()=>{
 let values=[];
 const d=load(()=>values.length?values.shift():0.99);
 const original={type:"fieldGoal",shot:"layup",made:false,points:0};
 const a={team:"A",players:[player("A1",[original])]},b={team:"B",players:[player("B1",[])]};
 d.resolveGameDefense(a,b,{awards:[]});
 const second={type:"fieldGoal",shot:"layup",made:true,points:2,syntheticSecondChance:true};
 a.players[0].quarters[0].scoringEvents.push(second);
 a.players[0].pts+=2;a.players[0].fga+=1;a.players[0].fgm+=1;
 a.players[0].quarters[0].pts+=2;a.players[0].quarters[0].fga+=1;a.players[0].quarters[0].fgm+=1;
 values=[0];
 const result=d.resolveGameDefense(a,b,{awards:[],incremental:true,onlyEvent:second});
 assert.equal(result.blocks,1);assert.equal(b.players[0].blocks,1);
 assert.equal(original.defenseResolved,true);
 assert.equal(second.blocked,true);assert.equal(a.players[0].pts,0);
 assert.equal(a.players[0].fga,2);assert.equal(a.players[0].fgm,0);
});
test("game matchup assignments are shared by defense and arena play data",()=>{
 const html=fs.readFileSync("index.html","utf8");
 const start=html.indexOf("function assignGameMatchups(offense,defense){");
 const end=html.indexOf("\nfunction playGame",start);
 assert.ok(start>=0&&end>start,"matchup assignment helper must exist");
 const context={A:{players:[{quarters:[{scoringEvents:[{type:"fieldGoal"}],defensiveEvents:[{type:"ballHandling"}]}],overtime:[]},{quarters:[],overtime:[]},{quarters:[],overtime:[]}]},B:{players:[{},{},{}]}};
 const helper=html.slice(start,end);
 vm.runInNewContext(helper+"\nassignGameMatchups(A,B);",{...context});
 assert.equal(context.A.players[0].quarters[0].scoringEvents[0].defenderIndex,0);
 assert.equal(context.A.players[0].quarters[0].defensiveEvents[0].defenderIndex,0);
 const playsContext={window:{}};
 vm.runInNewContext(fs.readFileSync("plays.js","utf8"),playsContext);
 const makePlayer=(events)=>({quarters:[{scoringEvents:events}],overtime:[]});
 const data={teams:[
  {players:[makePlayer([{type:"fieldGoal",shot:"layup",points:2,made:true,defenderIndex:2}]),makePlayer([]),makePlayer([])]},
  {players:[makePlayer([]),makePlayer([]),makePlayer([])]}
 ]};
 const possession=playsContext.window.CalCityPlays.buildPlays(data).find(e=>e.team===0&&e.kind==="possession");
 assert.equal(possession.defender,2);
});

test("stolen attempts remain in the event stream for replay but do not create rebounds",()=>{
 const values=[0,0.99],d=load(()=>values.length?values.shift():0.99),offense=player("A1",[{type:"fieldGoal",shot:"layup",made:true,points:2}]);
 offense.quarters[0].defensiveEvents=[{type:"ballHandling"}];
 const a={team:"A",players:[offense]},b={team:"B",players:[player("B1",[])]};
 d.resolveGameDefense(a,b,{awards:[]});
 const ev=offense.quarters[0].defensiveEvents[0];
 assert.equal(ev.stolen,true);assert.equal(offense.pts,2);assert.equal(offense.fga,1);
 assert.equal(offense.quarters[0].scoringEvents.length,1);
 const html=fs.readFileSync("index.html","utf8");
 assert.ok(html.includes("ev.cancelled===true"));
});

test("play timeline retains a turnover without creating a rebound",()=>{
 const context={window:{}};vm.runInNewContext(fs.readFileSync("plays.js","utf8"),context);
 const p=(events)=>({quarters:[{scoringEvents:events,reboundEvents:[]}],overtime:[]});
 const data={teams:[{players:[p([{type:"fieldGoal",shot:"layup",made:false,points:0,cancelled:true,stolen:true,stolenBy:"B1",stolenByIndex:0}])]}, {players:[p([])]}]};
 const events=context.window.CalCityPlays.buildPlays(data);
 assert.equal(events.filter(e=>e.kind==="turnover").length,1);
 assert.equal(events.filter(e=>e.kind==="rebound").length,0);
 assert.equal(events.find(e=>e.kind==="turnover").stolenBy,"B1");
});

test("defensive-event steals flow into the play timeline as a turnover for the player who lost the ball",()=>{
 const context={window:{}};vm.runInNewContext(fs.readFileSync("plays.js","utf8"),context);
 const make=(name,defensiveEvents=[])=>({name,quarters:[{scoringEvents:[],defensiveEvents}],overtime:[]});
 const data={teams:[
  {players:[make("A1",[{type:"ballHandling",stolen:true,turnover:true,stolenBy:"B2",stolenByIndex:1}]),make("A2"),make("A3")]},
  {players:[make("B1"),make("B2"),make("B3")]}
 ]};
 const events=context.window.CalCityPlays.buildPlays(data);
 const turnovers=events.filter(e=>e.kind==="turnover");
 assert.equal(turnovers.length,1);
 assert.equal(turnovers[0].team,0);
 assert.equal(turnovers[0].player,0);
 assert.equal(turnovers[0].stolen,true);
 assert.equal(turnovers[0].stolenByIndex,1);
});
