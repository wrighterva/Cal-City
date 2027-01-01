/* Cal City defensive engine.
 * Award-earned abilities are category-specific and career-long; help matchups are
 * explicitly represented so title winners can influence the correct play.
 * A player's assigned matchup defender is the primary candidate; help defense
 * remains an occasional secondary event.
 */
(function(global){
"use strict";
function normName(value){return String(value||"").trim().toLowerCase();}
function awardCredits(awards,category,name){
 return (Array.isArray(awards)?awards:[]).reduce(function(total,row){
  if(!row||String(row.category||"")!==category||normName(row.player)!==normName(name))return total;
  var credit=Number(row.credit);
  return total+(Number.isFinite(credit)?Math.max(0,credit):1);
 },0);
}
function awardBonus(awards,category,name){
 return Math.min(4,Math.max(0,awardCredits(awards,category,name)));
}
function weightedChance(base,bonus){
 return Math.min(0.30,base*(1+Math.max(0,Number(bonus)||0)*0.10));
}
function chooseDefender(defendingTeam,shooterIndex,event,awards,category){
 var players=defendingTeam.players||[];
 if(!players.length)return null;
 var assigned=event&&Number.isInteger(event.defenderIndex)?event.defenderIndex:shooterIndex;
 var primaryIndex=((Number(assigned)||0)%players.length+players.length)%players.length;
 var primary=players[primaryIndex];
 var requested=event&&Number.isInteger(event.helpDefenderIndex)?event.helpDefenderIndex:-1;
 var helper=requested>=0&&requested<players.length&&requested!==primaryIndex?players[requested]:null;
 var helperHasTitle=helper&&awardBonus(awards,category,helper.name)>0;
 var helpChance=event&&event.doubleTeam?0.24:0.12;
 if(helperHasTitle)helpChance=Math.min(0.38,helpChance+0.12);
 if(helper&&Math.random()<helpChance)return helper;
 return primary;
}
function removeAndOneFreeThrow(player,period,event){
 if(!event||!event.andOneId)return;
 var events=period.scoringEvents||[];
 for(var j=events.length-1;j>=0;j--){
  var ft=events[j];
  if(!ft||ft.type!=="freeThrow"||String(ft.andOneId||"")!==String(event.andOneId))continue;
  var points=Number(ft.points)||0;
  if(ft.made===true){
   player.pts=Math.max(0,(Number(player.pts)||0)-points);
   period.pts=Math.max(0,(Number(period.pts)||0)-points);
   player.ftm=Math.max(0,(Number(player.ftm)||0)-1);
   period.ftm=Math.max(0,(Number(period.ftm)||0)-1);
  }
  player.fta=Math.max(0,(Number(player.fta)||0)-1);
  period.fta=Math.max(0,(Number(period.fta)||0)-1);
  events.splice(j,1);
 }
 event.andOne=false;
 event.andOneCancelled=true;
}
function removeAttempt(player,period,event,index,reason){
 var wasMade=event.made===true,points=Number(event.points)||0;
 var events=period.scoringEvents||[];
 var three=event.shot==="three"||event.three===true;
 event.stolen=reason==="steal";
 event.cancelled=true;
 event.cancellationReason=reason;
 if(wasMade){
  player.pts=Math.max(0,(Number(player.pts)||0)-points);
  period.pts=Math.max(0,(Number(period.pts)||0)-points);
  player.fgm=Math.max(0,(Number(player.fgm)||0)-1);
  period.fgm=Math.max(0,(Number(period.fgm)||0)-1);
  if(three){player.tpm=Math.max(0,(Number(player.tpm)||0)-1);period.tpm=Math.max(0,(Number(period.tpm)||0)-1);}
 }
 event.points=0;
 event.made=false;
 removeAndOneFreeThrow(player,period,event);
 /* Keep canceled event in official stream for replay/audit. */
 player.fga=Math.max(0,(Number(player.fga)||0)-1);
 period.fga=Math.max(0,(Number(period.fga)||0)-1);
 if(three){player.tpa=Math.max(0,(Number(player.tpa)||0)-1);period.tpa=Math.max(0,(Number(period.tpa)||0)-1);}
}
function resolveGameDefense(teamA,teamB,options){
 options=options||{};
 var incremental=options.incremental===true;
 var teams=[teamA,teamB],awards=options.awards||[],totals={steals:0,blocks:0,turnovers:0};
 if(!incremental){
  teams.forEach(function(team){
   (team.players||[]).forEach(function(player){
    ["steals","blocks","turnovers"].forEach(function(key){player[key]=0;});
    ["quarters","overtime"].forEach(function(bucket){
     (player[bucket]||[]).forEach(function(period){
      ["steals","blocks","turnovers"].forEach(function(key){period[key]=0;});
      (period.scoringEvents||[]).forEach(function(event){if(event&&event.type==="fieldGoal")event.defenseResolved=false;});
      (period.defensiveEvents||[]).forEach(function(event){if(event&&event.type==="ballHandling")event.defenseResolved=false;});
     });
    });
   });
  });
 }
 function resolvePeriod(periodIndex,overtime){
  teams.forEach(function(offense,offenseIndex){
   var defense=teams[1-offenseIndex];
   (offense.players||[]).forEach(function(shooter,shooterIndex){
    var periods=overtime?(shooter.overtime||[]):(shooter.quarters||[]);
    var period=periods[periodIndex];
    if(!period||(!Array.isArray(period.scoringEvents)&&!Array.isArray(period.defensiveEvents)))return;
    /* Steals and ordinary turnovers belong to explicit ball-handling
       opportunities, never to a field-goal attempt. The game generator can
       populate period.defensiveEvents without polluting the scoring stream. */
    var defensiveEvents=Array.isArray(period.defensiveEvents)?period.defensiveEvents:[];
    defensiveEvents.forEach(function(event){
     if(!event||event.type!=="ballHandling")return;
     if(options.onlyEvent&&event!==options.onlyEvent)return;
     if(event.defenseResolved===true)return;
     event.defenseResolved=true;
     var defender=chooseDefender(defense,shooterIndex,event,awards,"Steals Title");
     if(!defender)return;
     var defenderIndex=(defense.players||[]).indexOf(defender);
     var stealBonus=awardBonus(awards,"Steals Title",defender.name);
     if(Math.random()<Math.min(0.30,weightedChance(0.025,stealBonus)*(event.doubleTeam?1.22:1))){
      event.stolen=true;event.turnover=true;event.outcome="steal";
      event.stolenBy=defender.name;event.stolenByIndex=defenderIndex;
      shooter.turnovers=(Number(shooter.turnovers)||0)+1;
      period.turnovers=(Number(period.turnovers)||0)+1;
      defender.steals=(Number(defender.steals)||0)+1;
      var dp=(defender[overtime?"overtime":"quarters"]||[])[periodIndex];
      if(dp)dp.steals=(Number(dp.steals)||0)+1;
      totals.steals++;totals.turnovers++;
      return;
     }
     if(Math.random()<0.012){
      /* This turnover is caused by the selected defender, so it is a steal.
         Cal City has no separate bad-pass/out-of-bounds turnover pathway. */
      event.turnover=true;event.stolen=true;event.outcome="steal";
      event.stolenBy=defender.name;event.stolenByIndex=defenderIndex;
      shooter.turnovers=(Number(shooter.turnovers)||0)+1;
      period.turnovers=(Number(period.turnovers)||0)+1;
      defender.steals=(Number(defender.steals)||0)+1;
      var dp=(defender[overtime?"overtime":"quarters"]||[])[periodIndex];
      if(dp)dp.steals=(Number(dp.steals)||0)+1;
      totals.steals++;totals.turnovers++;
     }
    });
    var scoringEvents=Array.isArray(period.scoringEvents)?period.scoringEvents:[];
    for(var i=0;i<scoringEvents.length;i++){
     var event=scoringEvents[i];
     if(!event||event.type!=="fieldGoal")continue;
     if(options.onlyEvent&&event!==options.onlyEvent)continue;
     if(event.defenseResolved===true)continue;
     event.defenseResolved=true;
     var defender=chooseDefender(defense,shooterIndex,event,awards,"Blocks Title");
     if(!defender)continue;
     var blockBonus=awardBonus(awards,"Blocks Title",defender.name);
     if(Math.random()<Math.min(0.30,weightedChance(0.018,blockBonus)*(event.doubleTeam?1.22:1))){
      if(event.made===true){
       var points=Number(event.points)||0,three=event.shot==="three"||event.three===true;
       shooter.pts=Math.max(0,(Number(shooter.pts)||0)-points);
       period.pts=Math.max(0,(Number(period.pts)||0)-points);
       shooter.fgm=Math.max(0,(Number(shooter.fgm)||0)-1);
       period.fgm=Math.max(0,(Number(period.fgm)||0)-1);
       if(three){shooter.tpm=Math.max(0,(Number(shooter.tpm)||0)-1);period.tpm=Math.max(0,(Number(period.tpm)||0)-1);}
      }
      removeAndOneFreeThrow(shooter,period,event);
      event.made=false;event.points=0;event.blocked=true;event.blockedBy=defender.name;
      event.blockedByIndex=(defense.players||[]).indexOf(defender);
      defender.blocks=(Number(defender.blocks)||0)+1;
      var bp=(defender[overtime?"overtime":"quarters"]||[])[periodIndex];
      if(bp)bp.blocks=(Number(bp.blocks)||0)+1;
      totals.blocks++;
     }
    }
   });
  });
 }
 var maxPeriods=Math.max.apply(null,teams.map(function(t){
  return Math.max.apply(null,(t.players||[]).map(function(p){return (p.quarters||[]).length;}));
 }).concat([0]));
 for(var q=0;q<maxPeriods;q++)resolvePeriod(q,false);
 var maxOT=Math.max.apply(null,teams.map(function(t){
  return Math.max.apply(null,(t.players||[]).map(function(p){return (p.overtime||[]).length;}));
 }).concat([0]));
 for(var ot=0;ot<maxOT;ot++)resolvePeriod(ot,true);
 /* v5.8.515 — Reconcile official turnover totals from the authoritative
    ball-handling event ledger after defense resolution. A steal must always
    create exactly one turnover for the player who lost possession, including
    when the replay/box-score path is rebuilt independently. */
 teams.forEach(function(team){
  (team.players||[]).forEach(function(player){
   var playerTurnovers=0;
   ["quarters","overtime"].forEach(function(bucket){
    (player[bucket]||[]).forEach(function(period){
     var periodTurnovers=0;
     (Array.isArray(period.defensiveEvents)?period.defensiveEvents:[]).forEach(function(event){
      if(event&&(event.stolen===true||event.turnover===true))periodTurnovers++;
     });
     /* Legacy saves may contain a stolen scoring event. Count it only when
        it is not the same event object already present in defensiveEvents. */
     (Array.isArray(period.scoringEvents)?period.scoringEvents:[]).forEach(function(event){
      if(event&&(event.stolen===true||event.turnover===true)&&
         !(Array.isArray(period.defensiveEvents)&&period.defensiveEvents.indexOf(event)>=0))periodTurnovers++;
     });
     period.turnovers=periodTurnovers;
     playerTurnovers+=periodTurnovers;
    });
   });
   player.turnovers=playerTurnovers;
  });
 });
 teams.forEach(function(team){team.score=(team.players||[]).reduce(function(n,p){return n+(Number(p.pts)||0);},0);});
 return totals;
}
global.CalCityDefense={resolveGameDefense:resolveGameDefense,awardCredits:awardCredits,awardBonus:awardBonus};
})(typeof window!=="undefined"?window:globalThis);
