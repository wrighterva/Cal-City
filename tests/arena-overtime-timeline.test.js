"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("plays.js","utf8");
function makePeriod(points){
 return {scoringEvents:points.map((value,index)=>({shot:"layup",points:value,made:true,sequence:index})),defensiveEvents:[],reboundEvents:[]};
}
function makePlayer(ot=[]){
 return {quarters:Array.from({length:4},(_,q)=>({pts:1,scoringEvents:[{shot:"layup",points:1,made:true,sequence:q}],defensiveEvents:[],reboundEvents:[]})),overtime:ot};
}
function build(){
 const context={window:{}};
 vm.runInNewContext(source,context);
 const empty=[makePlayer(),makePlayer(),makePlayer()];
 const a=[makePlayer([makePeriod([2]),makePeriod([3])]),...empty.slice(1)];
 const b=[makePlayer([makePeriod([2]),makePeriod([3])]),...empty.slice(1)];
 return context.window.CalCityPlays.buildPlays({teams:[{name:"A",players:a},{name:"B",players:b}]});
}
test("regulation timeline contains exactly Q1 through Q4 and never maps overtime to Q4",()=>{
 const plays=build();
 const regulation=plays.filter(ev=>!ev.overtime);
 assert.deepEqual(Array.from(new Set(regulation.map(ev=>ev.q))).sort(),[0,1,2,3]);
 assert.ok(plays.filter(ev=>ev.overtime).every(ev=>ev.q>=4));
});
test("each recorded overtime period receives its own sequential replay period",()=>{
 const plays=build();
 const overtime=plays.filter(ev=>ev.overtime);
 assert.deepEqual(Array.from(new Set(overtime.map(ev=>ev.q))).sort(),[4,5]);
 assert.ok(overtime.every(ev=>ev.overtimePeriod===ev.q-3));
});
test("overtime replay event times stay inside their own period",()=>{
 const overtime=build().filter(ev=>ev.overtime);
 assert.ok(overtime.length>0);
 assert.ok(overtime.every(ev=>ev.localTime>=0&&ev.localTime<=1));
});

test("scoreboard advances from Q4 to OT without replaying Q4 scoring",()=>{
 const html=fs.readFileSync("index.html","utf8");
 const start=html.indexOf("function qPoints(team,q){");
 const end=html.indexOf("\nfunction gameClockProgress",start);
 assert.ok(start>=0&&end>start,"period-aware score functions must exist");
 const context={};
 vm.runInNewContext(html.slice(start,end)+"\nthis.scoreAt=scoreAt;",context);
 const team={players:[{pts:15,quarters:[1,2,3,4].map((pts)=>({pts,scoringEvents:[{localTime:.5,points:pts}]})),overtime:[{pts:5,scoringEvents:[{localTime:.5,points:5}]}]}]};
 assert.equal(context.scoreAt(team,.79,5),10);
 assert.equal(context.scoreAt(team,.8,5),10);
 assert.equal(context.scoreAt(team,.9,5),15);
});

test("all regulation and overtime events are sorted by period and local clock time",()=>{
 const plays=build();
 assert.ok(plays.every((ev,index)=>index===0||Number(plays[index-1].q)<Number(ev.q)||
  (Number(plays[index-1].q)===Number(ev.q)&&Number(plays[index-1].localTime)<=Number(ev.localTime))));
});
