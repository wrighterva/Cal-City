"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("function recordSeasonStatTitles(season){");
const end=html.indexOf("\nfunction finishSeason",start);
assert.ok(start>=0&&end>start,"season award resolver must exist");
const source=html.slice(start,end);
function run(records,priorAwards=[]){const state={individualSeasonAwards:priorAwards.slice(),records:{gameRecords:records}};vm.runInNewContext(source+"\nrecordSeasonStatTitles(1);",{state,document:{addEventListener(){}}});return state.individualSeasonAwards;}
function game(rows){return{year:1,playerGameStats:rows};}
test("steals title uses rebounds then blocks as statistical tiebreakers",()=>{const awards=run([game([{name:"A",steals:10,rebounds:8,blocks:1},{name:"B",steals:10,rebounds:9,blocks:0}])]).filter(a=>a.category==="Steals Title");assert.equal(awards.length,1);assert.equal(awards[0].player,"B");assert.equal(awards[0].credit,1);});
test("fully tied leaders split award credit evenly",()=>{const awards=run([game([{name:"A",blocks:7,rebounds:4,steals:2},{name:"B",blocks:7,rebounds:4,steals:2}])]).filter(a=>a.category==="Blocks Title");assert.equal(awards.length,2);assert.equal(awards[0].credit,.5);assert.equal(awards[1].credit,.5);});
test("three-point title uses percentage before points as its tiebreaker",()=>{const awards=run([game([{name:"A",tpm:20,tpa:50,points:100},{name:"B",tpm:20,tpa:40,points:80}])]).filter(a=>a.category==="3PT Title");assert.equal(awards.length,1);assert.equal(awards[0].player,"B");});

test("an earlier sole titleholder wins a later statistical tie",()=>{
 const prior=[{season:0,category:"Steals Title",player:"A",credit:1}];
 const awards=run([game([{name:"A",steals:10,rebounds:8,blocks:1},{name:"B",steals:10,rebounds:8,blocks:1}])],prior)
  .filter(a=>a.category==="Steals Title"&&a.season===1);
 assert.equal(awards.length,1);assert.equal(awards[0].player,"A");assert.equal(awards[0].credit,1);
 assert.equal(awards[0].titleholderTiebreaker,true);
});
test("previous shared title credit does not create a sole-titleholder advantage",()=>{
 const prior=[
  {season:0,category:"Blocks Title",player:"A",credit:.5},
  {season:0,category:"Blocks Title",player:"B",credit:.5}
 ];
 const awards=run([game([{name:"A",blocks:7,rebounds:4,steals:2},{name:"B",blocks:7,rebounds:4,steals:2}])],prior)
  .filter(a=>a.category==="Blocks Title"&&a.season===1);
 assert.equal(awards.length,2);
 assert.equal(awards[0].credit,.5);assert.equal(awards[1].credit,.5);
});

test("season awards close button uses the scoped delegated handler, not inline global lookup",()=>{
 const button=html.match(/<button[^>]*id="seasonMajorAwardsClose"[^>]*>/);
 assert.ok(button,"season awards close button must exist");
 assert.doesNotMatch(button[0],/onclick=/i,"close button must not call an IIFE-local function inline");
 assert.ok(html.includes('document.addEventListener("click",function(event){'),"scoped click handler must be registered");
 assert.ok(html.includes('closest("#seasonMajorAwardsClose")'),"handler must target the awards close button");
 assert.ok(html.includes("closeSeasonMajorAwardsPopup();"),"handler must invoke the scoped close function");
});
