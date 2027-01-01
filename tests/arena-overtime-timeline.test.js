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
