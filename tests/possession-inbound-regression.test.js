"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

function engine(){
 const window={};
 const source=fs.readFileSync("plays.js","utf8");
 vm.runInNewContext(source,{window});
 return window.CalCityPlays;
}
function game(){
 const teams=[0,1].map(ti=>({
  name:"Team "+ti,
  players:Array.from({length:3},(_,pi)=>({
   quarters:[{scoringEvents:Array.from({length:2},(_,n)=>({
    type:"fieldGoal",shot:"jumper",points:2,made:true,sequence:n
   }))}]
  }))
 }));
 return {teams};
}

test("separate possessions alternate between teams when both have pending events",()=>{
 const events=engine().buildPlays(game()).filter(e=>e.kind==="possession"&&!e.secondChance);
 const teams=events.map(e=>e.team);
 assert.ok(teams.length>=4,"fixture should create multiple possessions for both teams");
 for(let i=1;i<teams.length;i++){
  assert.notEqual(teams[i],teams[i-1],"separate possessions should alternate teams");
 }
});

test("inbound sequence hands off at half court to the next playmaker",()=>{
 const events=engine().buildPlays(game());
 const inbounds=events.filter(e=>e.kind==="inbound");
 assert.ok(inbounds.length>0,"made baskets should create inbound transitions");
 inbounds.forEach(inbound=>{
  assert.notEqual(inbound.handoffTarget,inbound.player,"inbounder cannot be the handoff receiver");
  assert.notEqual(inbound.handoffTarget,inbound.receiverTarget,"the receiver must pass to a different playmaker");
  const next=events.find(e=>e.kind==="possession"&&e.team===inbound.team&&e.localTime>inbound.localTime);
  if(next){
   assert.equal(next.fromInbound,true,"next possession should begin from the inbound catch");
   assert.equal(next.handler,inbound.handoffTarget,"the visible handoff target must initiate the next play");
  }
 });
});

test("weighted play timeline remains strictly ordered and ends at the quarter boundary",()=>{
 const events=engine().buildPlays(game()).filter(e=>e.q===0);
 for(let i=1;i<events.length;i++){
  assert.ok(events[i].localTime>events[i-1].localTime,"timeline events must not overlap or reverse");
 }
 assert.equal(events[events.length-1].localTime,1,"last event should finish at the quarter boundary");
});

test("inbound animation includes a visible half-court advance and final pass",()=>{
 const html=fs.readFileSync("index.html","utf8");
 assert.match(html,/phase<\.82/,"receiver should advance toward half court");
 assert.match(html,/phase<\.88/,"receiver should take a settling step");
 assert.match(html,/handoffT=\(phase-\.88\)\/\.12/,"receiver should pass after advancing");
 assert.match(html,/a\.inboundAction=t<\.43\?"run":\(t<\.59\?"receive":\(t<\.88\?"dribble":"pass"\)\)/);
});
