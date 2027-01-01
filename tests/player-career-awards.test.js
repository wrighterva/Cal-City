"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
test("player career season history includes award column beside team",()=>{
 assert.match(html,/<th>Season<\/th><th>Team<\/th><th>Awards<\/th>/);
 assert.match(html,/Scoring Title":"🏆 Scoring"/);
 assert.match(html,/Rebound Title":"🏆 Rebounds"/);
 assert.match(html,/3PT Title":"🏆 3PT"/);
});
test("season title awards attach to the correct player, season, and team",()=>{
 const start=html.indexOf("var playerSeasonAwards=Array.isArray(db.individualSeasonAwards)?db.individualSeasonAwards:[];");
 const end=html.indexOf("\nvar seasonRows=",start);
 assert.ok(start>=0&&end>start,"career award attachment block must exist");
 const source=html.slice(start,end);
 const db={individualSeasonAwards:[
  {season:65,category:"Scoring Title",player:"Alpha",teams:["Lions"]},
  {season:65,category:"Rebound Title",player:"Alpha",teams:["Rims"]},
  {season:64,category:"3PT Title",player:"Alpha",teams:["Lions"]},
  {season:65,category:"3PT Title",player:"Beta",teams:["Lions"]}
 ]};
 const seasons={
  "65|Lions":{year:65,team:"Lions"},
  "65|Rims":{year:65,team:"Rims"},
  "64|Lions":{year:64,team:"Lions"}
 };
 vm.runInNewContext(source,{db,name:"Alpha",seasons});
 assert.deepEqual(Array.from(seasons["65|Lions"].awards),["Scoring Title"]);
 assert.deepEqual(Array.from(seasons["65|Rims"].awards),["Rebound Title"]);
 assert.deepEqual(Array.from(seasons["64|Lions"].awards),["3PT Title"]);
});
