"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("plays.js","utf8");
function engine(){
 const context={window:{}};
 vm.runInNewContext(source,context);
 return context.window.CalCityPlays;
}
function player(scoringEvents=[],defensiveEvents=[],reboundEvents=[]){
 return {quarters:Array.from({length:4},(_,q)=>q===0?{scoringEvents,defensiveEvents,reboundEvents}: {})};
}
function game(reboundTeam,includeTurnover=false){
 const miss={shot:"jumper",points:0,made:false,type:"fieldGoal",sequence:0};
 const nextHome={shot:"layup",points:2,made:true,type:"fieldGoal",sequence:1};
 const nextAway={shot:"jumper",points:2,made:true,type:"fieldGoal",sequence:0};
 const rebound={shotTeam:0,shotPlayer:0,shotSequence:0,team:reboundTeam,player:0};
 const homePlayers=[player([miss,nextHome]),player(),player()];
 const awayPlayers=[player(includeTurnover?[]:[nextAway],includeTurnover?[{turnover:true}]:[]),player(),player()];
 homePlayers[0].quarters[0].reboundEvents=[rebound];
 return {teams:[{name:"Lions",players:homePlayers},{name:"Rims",players:awayPlayers}]};
}
test("offensive rebound keeps the shooting team on offense",()=>{
 const plays=engine().buildPlays(game(0)).filter(p=>p.q===0);
 const missIndex=plays.findIndex(p=>p.kind==="possession"&&p.team===0&&p.sequence===0);
 assert.equal(plays[missIndex+1].kind,"rebound");
 assert.equal(plays[missIndex+1].team,0);
 assert.equal(plays[missIndex+1].outletMode,"pass");
 assert.equal(plays[missIndex+1].outletX,670,"the outlet target should be just beyond mid-court in the attacking half");
 assert.equal(plays[missIndex+2].team,0,"the rebounding team must take the next possession");
});
test("defensive rebound gives the rebounding team the next possession",()=>{
 const plays=engine().buildPlays(game(1)).filter(p=>p.q===0);
 const missIndex=plays.findIndex(p=>p.kind==="possession"&&p.team===0&&p.sequence===0);
 assert.equal(plays[missIndex+1].kind,"rebound");
 assert.equal(plays[missIndex+1].team,1);
 assert.equal(plays[missIndex+1].outletMode,"dribble");
 assert.equal(plays[missIndex+1].outletX,null,"defensive rebounds should keep their transition outlet behavior");
 assert.equal(plays[missIndex+2].team,1,"the defensive rebounding team must take the next possession");
});
test("a turnover after a rebound changes possession back to the opponent",()=>{
 const plays=engine().buildPlays(game(1,true)).filter(p=>p.q===0);
 const missIndex=plays.findIndex(p=>p.kind==="possession"&&p.team===0&&p.sequence===0);
 assert.equal(plays[missIndex+1].kind,"rebound");
 assert.equal(plays[missIndex+1].team,1);
 assert.equal(plays[missIndex+2].kind,"turnover");
 assert.equal(plays[missIndex+2].team,1);
 assert.equal(plays[missIndex+3].team,0,"only the subsequent turnover should return possession to the opponent");
});
