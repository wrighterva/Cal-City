/* Cal City defensive engine
 * Independent statistical engine. No innate player attributes: award credits
 * provide capped, category-specific probability weights.
 */
(function(global){
"use strict";
function normName(value){return String(value||"").trim().toLowerCase();}
function awardCredits(awards,category,name){
 return (Array.isArray(awards)?awards:[]).reduce(function(total,row){
  if(!row||String(row.category||"")!==category||normName(row.player)!==normName(name))return total;
  var credit=Number(row.credit);
  return total+(Number.isFinite(credit)&&credit>0?credit:1);
 },0);
}
function awardBonus(awards,category,name){
 return Math.min(4,Math.max(0,awardCredits(awards,category,name)));
}
function weightedChance(base,bonus){
 return Math.min(0.30,base*(1+Math.max(0,Number(bonus)||0)*0.10));
}
function chooseDefender(defendingTeam,shooterIndex,kind){
 var players=defendingTeam.players||[];
 if(!players.length)return null;
 var primary=players[Math.min(players.length-1,Math.max(0,shooterIndex%players.length))];
 // Help defense is occasional; otherwise use the defender assigned to the matchup.
 if(players.length>1&&Math.random()<0.12){
  var candidates=players.filter(function(p){return p!==primary;});
  if(candidates.length)return candidates[Math.floor(Math.random()*candidates.length)];
 }
 return primary;
}
function removeAttempt(player,period,event,index){
 var events=period.scoringEvents||[];
 events.splice(index,1);
 var three=event.shot==="three"||event.three===true;
 if(event.made===true){var points=Number(event.points)||0;player.pts=Math.max(0,(Number(player.pts)||0)-points);period.pts=Math.max(0,(Number(period.pts)||0)-points);player.fgm=Math.max(0,(Number(player.fgm)||0)-1);period.fgm=Math.max(0,(Number(period.fgm)||0)-1);if(three){player.tpm=Math.max(0,(Number(player.tpm)||0)-1);period.tpm=Math.max(0,(Number(period.tpm)||0)-1);}}
 player.fga=Math.max(0,(Number(player.fga)||0)-1);
 period.fga=Math.max(0,(Number(period.fga)||0)-1);
 if(three){player.tpa=Math.max(0,(Number(player.tpa)||0)-1);period.tpa=Math.max(0,(Number(period.tpa)||0)-1);}
}
function resolveGameDefense(teamA,teamB,options){
 options=options||{};
 var teams=[teamA,teamB],awards=options.awards||[],totals={steals:0,blocks:0,turnovers:0};
 teams.forEach(function(team,teamIndex){
  (team.players||[]).forEach(function(player,playerIndex){
   ["steals","blocks","turnovers"].forEach(function(key){player[key]=0;});
   ["quarters","overtime"].forEach(function(bucket){
    (player[bucket]||[]).forEach(function(period){["steals","blocks","turnovers"].forEach(function(key){period[key]=0;});});
   });
  });
 });
 function resolvePeriod(periodIndex,overtime){
  teams.forEach(function(offense,offenseIndex){
   var defense=teams[1-offenseIndex];
   (offense.players||[]).forEach(function(shooter,shooterIndex){
    var periods=overtime?(shooter.overtime||[]):(shooter.quarters||[]);
    var period=periods[periodIndex];if(!period||!Array.isArray(period.scoringEvents))return;
    for(var i=0;i<period.scoringEvents.length;i++){
     var event=period.scoringEvents[i];
     if(!event||event.type!=="fieldGoal"||event.syntheticSecondChance||event.andOne)continue;
     var defender=chooseDefender(defense,shooterIndex,"steal");
     if(!defender)continue;
     var stealBonus=awardBonus(awards,"Steals Title",defender.name);
     if(Math.random()<weightedChance(0.025,stealBonus)){
      removeAttempt(shooter,period,event,i);i--;
      shooter.turnovers=(Number(shooter.turnovers)||0)+1;period.turnovers=(Number(period.turnovers)||0)+1;
      defender.steals=(Number(defender.steals)||0)+1;
      var dp=(defender[overtime?"overtime":"quarters"]||[])[periodIndex];if(dp)dp.steals=(Number(dp.steals)||0)+1;
      totals.steals++;totals.turnovers++;continue;
     }
     // Non-steal offensive mistakes are separately recorded as turnovers.
     if(Math.random()<0.012){
      removeAttempt(shooter,period,event,i);i--;
      shooter.turnovers=(Number(shooter.turnovers)||0)+1;period.turnovers=(Number(period.turnovers)||0)+1;
      totals.turnovers++;continue;
     }
     defender=chooseDefender(defense,shooterIndex,"block");
     if(!defender)continue;
     var blockBonus=awardBonus(awards,"Blocks Title",defender.name);
     if(Math.random()<weightedChance(0.018,blockBonus)){
      if(event.made===true){
       var points=Number(event.points)||0,three=event.shot==="three"||event.three===true;
       shooter.pts=Math.max(0,(Number(shooter.pts)||0)-points);
       period.pts=Math.max(0,(Number(period.pts)||0)-points);
       shooter.fgm=Math.max(0,(Number(shooter.fgm)||0)-1);period.fgm=Math.max(0,(Number(period.fgm)||0)-1);
       if(three){shooter.tpm=Math.max(0,(Number(shooter.tpm)||0)-1);period.tpm=Math.max(0,(Number(period.tpm)||0)-1);}
      }
      event.made=false;event.points=0;event.blocked=true;event.blockedBy=defender.name;
      defender.blocks=(Number(defender.blocks)||0)+1;
      var bp=(defender[overtime?"overtime":"quarters"]||[])[periodIndex];if(bp)bp.blocks=(Number(bp.blocks)||0)+1;
      totals.blocks++;
     }
    }
   });
  });
 }
 var maxPeriods=Math.max.apply(null,teams.map(function(t){return Math.max.apply(null,(t.players||[]).map(function(p){return (p.quarters||[]).length;}));}).concat([0]));
 for(var q=0;q<maxPeriods;q++)resolvePeriod(q,false);
 var maxOT=Math.max.apply(null,teams.map(function(t){return Math.max.apply(null,(t.players||[]).map(function(p){return (p.overtime||[]).length;}));}).concat([0]));
 for(var ot=0;ot<maxOT;ot++)resolvePeriod(ot,true);
 teams.forEach(function(team){team.score=(team.players||[]).reduce(function(n,p){return n+(Number(p.pts)||0);},0);});
 return totals;
}
global.CalCityDefense={resolveGameDefense:resolveGameDefense,awardCredits:awardCredits,awardBonus:awardBonus};
})(typeof window!=="undefined"?window:globalThis);
