"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("index.html","utf8");
test("each team has three active positions and exactly two bench roster positions",()=>{
 assert.match(html,/POSITIONS=\["C","SG","PG"\],ROSTER_POSITIONS=\["C","SG","PG","SUB1","SUB2"\]/);
 const playTeam=html.match(/function playTeam\(team\)\{[\s\S]*?\n\}/);
 assert.ok(playTeam,"playTeam must exist");
 assert.match(playTeam[0],/POSITIONS\.map/);
 assert.doesNotMatch(playTeam[0],/ROSTER_POSITIONS/);
});
test("roster editor, offseason contracts, and finalization include both substitutes",()=>{
 assert.match(html,/function buildRosterInputs\(\)[\s\S]*?ROSTER_POSITIONS\.forEach/);
 assert.match(html,/function saveRoster\(\)[\s\S]*?ROSTER_POSITIONS\.forEach/);
 assert.match(html,/function buildContractBoard\(\)[\s\S]*?ROSTER_POSITIONS\.forEach/);
 assert.ok(html.includes("TEAMS.forEach(t=>ROSTER_POSITIONS.forEach(p=>{"));
 assert.ok(html.includes("const name=state.roster[k];"));
});
test("team page displays five roster slots while franchise player remains one of the active three",()=>{
 assert.match(html,/const rows=\["C","SG","PG","SUB1","SUB2"\]\.map/);
 assert.match(html,/const franchiseOptions=rows\.filter\(p=>\["C","SG","PG"\]\.includes\(p\.pos\)/);
});
