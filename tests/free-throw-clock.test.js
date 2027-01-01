"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8"),start=html.indexOf("function gameClockProgress(progress,plays,periodCount){"),end=html.indexOf("\nfunction drawScore",start);
assert.ok(start>=0&&end>start,"free-throw-aware game clock helper must exist");
const c={};vm.runInNewContext(html.slice(start,end)+"\nthis.gameClockProgress=gameClockProgress;",c);
test("clock advances normally without free throws",()=>assert.equal(c.gameClockProgress(.375,[]),.375));
test("clock freezes across a free-throw attempt interval",()=>{const plays=[{q:0,localTime:.2,kind:"possession",scoringType:"fieldGoal"},{q:0,localTime:.4,kind:"possession",scoringType:"freeThrow"}];assert.equal(c.gameClockProgress(.05,plays),.05);assert.equal(c.gameClockProgress(.075,plays),.05);assert.equal(c.gameClockProgress(.1,plays),.05);assert.equal(c.gameClockProgress(.125,plays),.075);});
test("completed free throws in earlier quarters remain excluded",()=>{const plays=[{q:0,localTime:.4,kind:"possession",scoringType:"freeThrow"},{q:1,localTime:.3,kind:"possession",scoringType:"freeThrow"}];assert.equal(c.gameClockProgress(.75,plays),.75);});
test("ordinary possessions and turnovers do not stop the clock",()=>{const plays=[{q:0,localTime:.4,kind:"possession",scoringType:"fieldGoal"},{q:0,localTime:.7,kind:"turnover"}];assert.equal(c.gameClockProgress(.5,plays),.5);});

test("overtime free throws freeze only the overtime clock",()=>{
 const plays=[{q:4,localTime:.4,kind:"possession",scoringType:"freeThrow"}];
 assert.ok(Math.abs(c.gameClockProgress(.85,plays,5)-.80)<1e-9);
 assert.ok(Math.abs(c.gameClockProgress(.875,plays,5)-.80)<1e-9);
 assert.ok(Math.abs(c.gameClockProgress(.90,plays,5)-.82)<1e-9);
});

test("completed regulation free throws cannot pull the overtime clock back into Q4",()=>{
 const plays=[{q:0,localTime:.4,kind:"possession",scoringType:"freeThrow"},{q:1,localTime:.4,kind:"possession",scoringType:"freeThrow"},{q:2,localTime:.4,kind:"possession",scoringType:"freeThrow"},{q:3,localTime:.4,kind:"possession",scoringType:"freeThrow"}];
 assert.equal(c.gameClockProgress(.8,plays,5),.8);
});
