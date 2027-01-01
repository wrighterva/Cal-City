/* Cal City play engine — v5.8.513 separates each overtime period from regulation and preserves quarter-specific replay timing.
* Extracted from the arena engine. Keep gameplay logic here so index.html
* only coordinates the play engine with the arena renderer.
*/
(function(global){
"use strict";
/* Match choreography to the recorded shot type. Perimeter shots must
   never inherit a drive/cut-to-rim set; those remain available for finishes. */
function choosePlayType(shot,sequence,period,teamIndex){
var seed=(sequence+period+teamIndex)%8;
/* Match each play family to the kind of ending it is designed to create.
   Stop-and-Pop is a handler-led pull-up. Spot-Up Shooter is a catch-and-shoot
   three: player 2 screens the middle defender at the free-throw-line area. */
if(shot==="three")return ["pickAndRoll","offBallScreen","fiveOutMotion","postUpKick","driveAndKick","isoDrive","stopAndPop","spotUpShooter"][seed];
if(shot==="jumper")return ["pickAndRoll","offBallScreen","postUpKick","driveAndKick","isoDrive","fiveOutMotion","stopAndPop"][seed];
if(shot==="layup"||shot==="dunk")return ["pickAndRoll","giveAndGo","backdoorCut","isoDrive","driveAndKick","pickAndRoll"][seed];
return "pickAndRoll";
}
function buildPlays(data){
var plays=[];
for(var q=0;q<4;q++){
var queues=[[],[]],reboundLookup=new Map();
data.teams.forEach(function(team,ti){
(team.players||[]).forEach(function(p,pi){
var quarter=(p.quarters||[])[q]||{},events=Array.isArray(quarter.scoringEvents)?quarter.scoringEvents:[];
events.forEach(function(ev,seq){
if(ev&&ev.syntheticSecondChance)return;
if(!ev)return;
queues[ti].push({player:pi,shot:ev.shot||"layup",points:Number(ev.points)||0,made:!!ev.made,
cancelled:ev.cancelled===true,stolen:ev.stolen===true,stolenBy:ev.stolenBy||null,stolenByIndex:Number.isInteger(ev.stolenByIndex)?ev.stolenByIndex:null,turnoverBy:ev.turnoverBy||null,turnoverByIndex:Number.isInteger(ev.turnoverByIndex)?ev.turnoverByIndex:null,
scoringType:ev.type||"fieldGoal",attempt:ev.attempt||null,trip:ev.trip||null,
andOne:!!ev.andOne,andOneId:ev.andOneId||null,blocked:!!ev.blocked,blockedBy:ev.blockedBy||null,blockedByIndex:Number.isInteger(ev.blockedByIndex)?ev.blockedByIndex:null,
defenderIndex:Number.isInteger(ev.defenderIndex)?ev.defenderIndex:null,
assistByIndex:Number.isInteger(ev.assistByIndex)?ev.assistByIndex:null,assistBy:ev.assistBy||null,playType:ev.playType||null,
location:ev.location||((ev.shot==="three")?"topKey":"paint"),sequence:seq});
});
(Array.isArray(quarter.defensiveEvents)?quarter.defensiveEvents:[]).forEach(function(ev,defenseSequence){
if(!ev||(!ev.stolen&&!ev.turnover))return;
/* A ball-handling turnover is a real timeline event, not a canceled shot.
   Keep the handler and actual defender so the arena can animate the change
   of possession and the box score can retain the correct attribution. */
queues[ti].push({player:pi,shot:"layup",points:0,made:false,cancelled:true,
kind:"turnover",stolen:ev.stolen===true,stolenBy:ev.stolenBy||null,
stolenByIndex:Number.isInteger(ev.stolenByIndex)?ev.stolenByIndex:null,
turnoverBy:ev.turnoverBy||null,turnoverByIndex:Number.isInteger(ev.turnoverByIndex)?ev.turnoverByIndex:null,
scoringType:"ballHandling",defenderIndex:Number.isInteger(ev.defenderIndex)?ev.defenderIndex:null,
sequence:events.length+defenseSequence,location:"topKey"});
});
(Array.isArray(quarter.reboundEvents)?quarter.reboundEvents:[]).forEach(function(reb){reboundLookup.set(String(reb.shotTeam)+":"+String(reb.shotPlayer)+":"+String(reb.shotSequence),reb);});
});
});
var teamTargets=[0,1].map(function(ti){var totals=[0,0,0];queues[ti].forEach(function(item){if(item.player>=0&&item.player<3)totals[item.player]+=Math.max(0,Number(item.points)||0);});return totals;});
var nextTeam=q%2,quarterEvents=[],guard=0,forcedFreeThrow=null;
while((queues[0].length||queues[1].length)&&guard++<600){
if(!queues[nextTeam].length)nextTeam=1-nextTeam;
if(!queues[nextTeam].length)break;
var ti=nextTeam,team=data.teams[ti],count=Math.max(1,(team.players||[]).length);
var targetPoints=teamTargets[ti],scoredPoints=[0,0,0];
quarterEvents.filter(function(item){return item.team===ti;}).forEach(function(item){if(item.player>=0&&item.player<3&&item.made)scoredPoints[item.player]+=Math.max(0,Number(item.points)||0);});
/* Preserve each player's original event order, but choose the next player's
   pending event by progress toward that player's generated quarter target. */
var firstByPlayer={},chosenIndex=-1,bestProgress=Infinity;
/* A standard two-shot free-throw trip is one continuous sequence. Once
   attempt 1 is selected, force that shooter's attempt 2 next, ahead of
   the normal player-balancing scheduler. */
if(forcedFreeThrow&&forcedFreeThrow.team===ti){
 chosenIndex=queues[ti].findIndex(function(item){
  return item.player===forcedFreeThrow.player&&item.scoringType==="freeThrow"&&
   item.trip===forcedFreeThrow.trip&&Number(item.attempt)===2;
 });
 forcedFreeThrow=null;
}
if(chosenIndex<0){
 queues[ti].forEach(function(item,index){
  if(firstByPlayer[item.player]!==undefined)return;
  firstByPlayer[item.player]=index;
  var target=targetPoints[item.player]||0;
  var progress=target>0?scoredPoints[item.player]/target:1;
  if(progress<bestProgress){bestProgress=progress;chosenIndex=index;}
 });
}
if(chosenIndex<0)chosenIndex=0;
var basket=queues[ti].splice(chosenIndex,1)[0],shooter=basket.player;
var handler=(shooter+1)%count,screener=(shooter+2)%count;
/* Deterministic rotation remains stable, but shot type constrains the set:
   threes stay on perimeter actions; jumpers curl to mid-range. */
var playType=basket.playType||choosePlayType(basket.shot,basket.sequence,q,ti);
quarterEvents.push({team:ti,player:shooter,kind:basket.kind||((basket.cancelled||basket.stolen)?"turnover":"possession"),shot:basket.shot,points:basket.points,
made:basket.made,cancelled:!!basket.cancelled,stolen:!!basket.stolen,stolenBy:basket.stolenBy||null,stolenByIndex:basket.stolenByIndex,turnoverBy:basket.turnoverBy||null,turnoverByIndex:basket.turnoverByIndex,
scoringType:basket.scoringType,attempt:basket.attempt,trip:basket.trip,
andOne:!!basket.andOne,andOneId:basket.andOneId||null,blocked:!!basket.blocked,blockedBy:basket.blockedBy||null,blockedByIndex:Number.isInteger(basket.blockedByIndex)?basket.blockedByIndex:null,
assistByIndex:basket.assistByIndex,assistBy:basket.assistBy||null,
location:basket.location,handler:(playType==="stopAndPop"?shooter:(Number.isInteger(basket.assistByIndex)?basket.assistByIndex:(playType==="isoDrive"?shooter:handler))),screener:screener,target:shooter,
defender:Number.isInteger(basket.defenderIndex)?basket.defenderIndex:shooter,matchups:[0,1,2],sequence:basket.sequence,playType:playType,
defenseType:((basket.sequence+q+ti)%3===0?"twoOneZone":"manToMan")});
var missedAttempt=!basket.cancelled&&!basket.made&&(basket.scoringType!=="freeThrow"||Number(basket.attempt)>=2||!!basket.andOne||!basket.trip);
var reboundRecord=missedAttempt?reboundLookup.get(String(ti)+":"+String(basket.player)+":"+String(basket.sequence)):null;
var nextFreeThrowIndex=-1;
if(basket.scoringType==="freeThrow"&&basket.trip!=null&&Number(basket.attempt)===1){
 nextFreeThrowIndex=queues[ti].findIndex(function(item){
  return item.player===basket.player&&item.scoringType==="freeThrow"&&
   item.trip===basket.trip&&Number(item.attempt)===2;
 });
 if(nextFreeThrowIndex>=0)forcedFreeThrow={team:ti,player:basket.player,trip:basket.trip};
}
var sameFreeThrowTrip=nextFreeThrowIndex>=0;
var reboundTeam=reboundRecord&&Number(reboundRecord.team);
var validReboundTeam=Number.isInteger(reboundTeam)&&(reboundTeam===0||reboundTeam===1);
var offensiveRebound=validReboundTeam&&reboundTeam===ti;
if(basket.kind==="turnover"){
 nextTeam=1-ti;
}else if(basket.andOne&&basket.scoringType==="fieldGoal"){
 /* An and-one retains the same live possession through its free throw. */
 nextTeam=ti;
}else if(sameFreeThrowTrip){
 /* Keep a multi-shot free-throw trip together; it is not a new possession. */
 nextTeam=ti;
}else if(validReboundTeam&&offensiveRebound){
 /* An offensive board is the only ordinary missed-shot continuation that
    legitimately keeps the same team on offense. */
 nextTeam=ti;
}else{
 /* Every completed possession changes teams when the opponent has a
    pending event. Do not let a stale rebound/queue pointer repeat a team. */
 nextTeam=queues[1-ti].length?1-ti:ti;
}
}

/* Link each animated rebound to the exact missed shot and official rebounder.
   No shuffled synthetic credits, omitted credits, or invented shot/rebound pairings. */
var spacedEvents=[],missedAttempts=[];
quarterEvents.forEach(function(ev){
spacedEvents.push(ev);
var isMiss=!ev.cancelled&&!ev.made&&(ev.scoringType!=="freeThrow"||Number(ev.attempt)>=2||!!ev.andOne||!ev.trip);
if(isMiss)missedAttempts.push(ev);
});
function appendReboundChain(miss,depth,anchorEvent){
if(depth>10000)return;
var record=reboundLookup.get(String(miss.team)+":"+String(miss.player)+":"+String(miss.sequence));
if(!record)return;
var credit={team:Number(record.team),player:Number(record.player)};
if(!data.teams[credit.team]||!data.teams[credit.team].players||!data.teams[credit.team].players[credit.player])return;
var at=spacedEvents.indexOf(anchorEvent||miss);
if(at<0)return;
var reboundEvent={team:credit.team,player:credit.player,kind:"rebound",points:0,
reboundPlayers:[credit],shotTeam:miss.team,shotSequence:miss.sequence,shotPlayer:miss.player,
shotStyle:miss.shot,shotLocation:miss.location,shotQ:q,
outletTarget:(credit.player+1+(Number(miss.sequence)||0)%2)%Math.max(1,(data.teams[credit.team].players||[]).length),
outletMode:credit.team===miss.team?"pass":"dribble",
outletX:credit.team===miss.team?600+((miss.team===0?1:-1)*(q<2?1:-1))*70:null,
reboundDefender:(Number(miss.sequence||0)+q+miss.team)%Math.max(1,(data.teams[1-miss.team].players||[]).length)};
spacedEvents.splice(at+1,0,reboundEvent);
var follow=record.secondChance;
if(!follow)return;
var secondChanceEvent={team:Number(follow.team),player:Number(follow.player),kind:"possession",
shot:follow.shot||"layup",points:Number(follow.points)||0,made:!!follow.made,
scoringType:"fieldGoal",location:follow.location||"paint",sequence:Number(follow.sequence),
handler:(Number(follow.player)+1)%Math.max(1,data.teams[Number(follow.team)].players.length),
screener:(Number(follow.player)+2)%Math.max(1,data.teams[Number(follow.team)].players.length),
target:Number(follow.player),defender:Number.isInteger(follow.defenderIndex)?Number(follow.defenderIndex):Number(follow.player),blocked:!!follow.blocked,blockedBy:follow.blockedBy||null,blockedByIndex:Number.isInteger(follow.blockedByIndex)?Number(follow.blockedByIndex):null,matchups:[0,1,2],
playType:choosePlayType(follow.shot||"layup",Number(follow.sequence)||0,q,Number(follow.team)||0),secondChance:true,defenseType:"manToMan"};
spacedEvents.splice(at+2,0,secondChanceEvent);
if(!secondChanceEvent.made){
appendReboundChain({team:secondChanceEvent.team,player:secondChanceEvent.player,
sequence:secondChanceEvent.sequence,shot:secondChanceEvent.shot,location:secondChanceEvent.location},depth+1,secondChanceEvent);
}
}
missedAttempts.forEach(function(miss){appendReboundChain(miss,0);});
/* Made-basket inbound: insert a visual-only possession transition after
   the final made shot/free throw. A made first free throw in a two-shot trip
   does not trigger an inbound; the final made attempt does. */
var withInbounds=[];
spacedEvents.forEach(function(ev,index){
 withInbounds.push(ev);
 if(ev.kind!=="possession"||!ev.made||ev.cancelled)return;
 var next=spacedEvents[index+1];
 var sameFreeThrowTrip=(ev.scoringType==="freeThrow"||ev.andOne)&&next&&next.kind==="possession"&&
   next.scoringType==="freeThrow"&&next.team===ev.team&&next.trip===ev.trip;
 if(sameFreeThrowTrip)return;
 var inboundTeam=1-ev.team;
 var inboundCount=Math.max(1,(data.teams[inboundTeam].players||[]).length);
 var nextPossession=spacedEvents.slice(index+1).find(function(item){return item.kind==="possession"&&item.team===inboundTeam;});
 var receiverTarget=inboundCount>1?1:0;
 var handoffTarget=nextPossession&&Number.isInteger(nextPossession.handler)?nextPossession.handler:(receiverTarget+1)%inboundCount;
 if(handoffTarget===receiverTarget||handoffTarget===0)handoffTarget=(receiverTarget+1)%inboundCount;
 if(handoffTarget===0)handoffTarget=receiverTarget;
 if(nextPossession){
  nextPossession.handler=handoffTarget;
  nextPossession.fromInbound=true;
 }
 withInbounds.push({
   team:inboundTeam,player:0,kind:"inbound",points:0,
   receiverTarget:receiverTarget,handoffTarget:handoffTarget,
   scoredByTeam:ev.team,scoredSequence:ev.sequence,
   scoringType:"inbound",q:q
 });
});
spacedEvents=withInbounds;
/* v5.8.504 — The team receiving a made-basket inbound must own the next
   live sequence. The inbound is not a dead visual cutaway: carry that same
   team's first pending possession/turnover directly after the inbound so
   the receiver can advance into a half-court play before the opponent gets
   another turn. This changes presentation order only, never scoring data. */
for(var inboundIndex=0;inboundIndex<spacedEvents.length;inboundIndex++){
 var inboundEvent=spacedEvents[inboundIndex];
 if(!inboundEvent||inboundEvent.kind!=="inbound")continue;
 var ownNextIndex=-1;
 for(var searchIndex=inboundIndex+1;searchIndex<spacedEvents.length;searchIndex++){
  var candidate=spacedEvents[searchIndex];
  if(candidate.team===inboundEvent.team&&
     candidate.kind==="possession"){
   ownNextIndex=searchIndex;break;
  }
 }
 if(ownNextIndex<0){
  /* Some generated quarters contain no remaining recorded shot for the
     inbounding side. Never skip its possession to satisfy the other team's
     pre-generated scoring queue: insert a non-stat half-court setup instead. */
  var inboundRoster=data.teams[inboundEvent.team].players||[];
  var setupHandler=Number.isInteger(inboundEvent.handoffTarget)?inboundEvent.handoffTarget:(Number.isInteger(inboundEvent.receiverTarget)?inboundEvent.receiverTarget:1);
  var setupCount=Math.max(1,inboundRoster.length);
  var setupPlay={team:inboundEvent.team,player:setupHandler,kind:"possession",
   points:0,made:false,cancelled:false,scoringType:"fieldGoal",shot:"jumper",
   location:"topKey",sequence:-1,handler:setupHandler,
   screener:(setupHandler+1)%setupCount,target:setupHandler,
   defender:setupHandler,matchups:[0,1,2],playType:"fiveOutMotion",
   defenseType:"manToMan",q:inboundEvent.q,fromInbound:true,
   visualOnly:true,noShot:true};
  spacedEvents.splice(inboundIndex+1,0,setupPlay);
  continue;
 }
 var ownNext=spacedEvents[ownNextIndex];
 ownNext.fromInbound=true;
 if(Number.isInteger(inboundEvent.handoffTarget))ownNext.handler=inboundEvent.handoffTarget;
 if(ownNextIndex>inboundIndex+1){
  spacedEvents.splice(ownNextIndex,1);
  spacedEvents.splice(inboundIndex+1,0,ownNext);
 }
}
 /* A defensive rebound can launch a fast break on the next possession.
Only the team that secured the rebound receives the transition label. */
var pendingFastBreakTeam=null;
var timelineWeights=spacedEvents.map(function(ev){
 /* Give live possessions and inbound sequences more screen time than
    quick rebound/turnover transitions, keeping the quarter clock continuous. */
 if(ev.kind==="possession")return 1.5;
 if(ev.kind==="inbound")return 1.35;
 if(ev.kind==="rebound")return .58;
 if(ev.kind==="turnover")return .9;
 return 1;
});
var totalTimelineWeight=timelineWeights.reduce(function(sum,value){return sum+value;},0)||1;
var elapsedTimelineWeight=0;
spacedEvents.forEach(function(ev,i){
if(ev.kind==="rebound"){
/* Only a defensive rebound starts a transition break. An offensive
  rebound must outlet the ball and flow into a fresh half-court set. */
pendingFastBreakTeam=ev.team!==ev.shotTeam?ev.team:null;
}else if(ev.kind==="turnover"){
pendingFastBreakTeam=1-ev.team;
}else if(ev.kind==="possession"){
if(pendingFastBreakTeam===ev.team){
ev.fastBreak=true;
ev.playType="fastBreak";
}
pendingFastBreakTeam=null;
}
elapsedTimelineWeight+=timelineWeights[i];
ev.q=q;ev.localTime=elapsedTimelineWeight/totalTimelineWeight;plays.push(ev);
/* Inbound transitions are visual-only timeline events. They do not
   belong to a player's scoring ledger and must never be dereferenced as
   scoring events (test fixtures and older saves may omit empty quarters). */
if(ev.scoringType&&ev.kind!=="inbound"){
var sourceTeam=data.teams[ev.team];
var sourcePlayer=sourceTeam&&sourceTeam.players&&sourceTeam.players[ev.player];
var sourceQuarter=sourcePlayer&&(sourcePlayer.quarters||[])[q];
var sourceEvents=sourceQuarter&&Array.isArray(sourceQuarter.scoringEvents)?sourceQuarter.scoringEvents:[];
var matching=sourceEvents[ev.sequence];
if(matching)matching.localTime=ev.localTime;
}
});
}
/* Overtime events use the same exact-shot rebound mapping as regulation. */
var maxOvertimePeriods=Math.max.apply(null,data.teams.map(function(team){return Math.max(0,...(team.players||[]).map(function(player){return (player.overtime||[]).length;}));}));
for(var oi=0;oi<maxOvertimePeriods;oi++){
var otReboundLookup=new Map();
data.teams.forEach(function(team,ti){
(team.players||[]).forEach(function(player){
var period=(player.overtime||[])[oi];
(Array.isArray(period&&period.reboundEvents)?period.reboundEvents:[]).forEach(function(reb){
otReboundLookup.set(String(reb.shotTeam)+":"+String(reb.shotPlayer)+":"+String(reb.shotSequence),reb);
});
});
});
function appendOTRebound(miss,depth,baseTime){
if(depth>10000)return;
var record=otReboundLookup.get(String(miss.team)+":"+String(miss.player)+":"+String(miss.sequence));
if(!record)return;
var rt=Number(record.team),rp=Number(record.player);
if(!data.teams[rt]||!data.teams[rt].players||!data.teams[rt].players[rp])return;
/* Reserve a small sub-slot before the next original overtime event.
   Deeper rebound chains approach the end of this slot without overtaking it. */
var reboundTime=Math.min(.999,baseTime+(0.001*(1-Math.pow(0.5,depth+1))));
plays.push({q:4+oi,localTime:reboundTime,team:rt,player:rp,kind:"rebound",points:0,
reboundPlayers:[{team:rt,player:rp}],shotTeam:miss.team,shotPlayer:miss.player,shotSequence:miss.sequence,
shotStyle:miss.shot||"layup",shotLocation:miss.location||"paint",shotQ:4+oi,overtime:true,overtimePeriod:oi+1,
outletTarget:(rp+1+Number(miss.sequence||0)%2)%Math.max(1,data.teams[rt].players.length),
outletMode:rt===miss.team?"pass":"dribble",
outletX:rt===miss.team?600-((miss.team===0?1:-1))*70:null,
reboundDefender:(Number(miss.sequence||0)+oi+miss.team)%Math.max(1,data.teams[1-miss.team].players.length)});
var follow=record.secondChance;
if(!follow)return;
var followTime=Math.min(.999,baseTime+(0.001*(1-Math.pow(0.5,depth+2))));
plays.push({q:4+oi,localTime:followTime,team:Number(follow.team),player:Number(follow.player),kind:"possession",
shot:follow.shot||"layup",points:Number(follow.points)||0,made:!!follow.made,scoringType:"fieldGoal",
location:follow.location||"paint",sequence:Number(follow.sequence),handler:(Number(follow.player)+1)%3,
screener:(Number(follow.player)+2)%3,target:Number(follow.player),defender:Number.isInteger(follow.defenderIndex)?Number(follow.defenderIndex):Number(follow.player),
matchups:[0,1,2],blocked:!!follow.blocked,blockedBy:follow.blockedBy||null,blockedByIndex:Number.isInteger(follow.blockedByIndex)?Number(follow.blockedByIndex):null,playType:choosePlayType(follow.shot||"layup",Number(follow.sequence)||0,oi,Number(follow.team)||0),secondChance:true,defenseType:"manToMan",overtime:true,overtimePeriod:oi+1});
if(!follow.made)appendOTRebound({team:Number(follow.team),player:Number(follow.player),sequence:Number(follow.sequence),shot:follow.shot,location:follow.location},depth+1,baseTime);
}
data.teams.forEach(function(team,ti){
(team.players||[]).forEach(function(player,pi){
var ot=(player.overtime||[])[oi];
(ot&&Array.isArray(ot.scoringEvents)?ot.scoringEvents:[]).forEach(function(ev,ei){
if(ev&&ev.syntheticSecondChance)return;
var baseTime=Math.min(.99,(ei+1)/((ot&&Array.isArray(ot.scoringEvents)?ot.scoringEvents.length:0)+(ot&&Array.isArray(ot.defensiveEvents)?ot.defensiveEvents.length:0)+1));
plays.push({q:4+oi,localTime:baseTime,team:ti,player:pi,kind:(ev.cancelled===true||ev.stolen===true)?"turnover":"possession",
shot:ev.shot||"layup",points:Number(ev.points)||0,made:!!ev.made,cancelled:ev.cancelled===true,stolen:ev.stolen===true,stolenBy:ev.stolenBy||null,stolenByIndex:Number.isInteger(ev.stolenByIndex)?ev.stolenByIndex:null,scoringType:ev.type||"fieldGoal",
attempt:ev.attempt||null,trip:ev.trip||null,assistByIndex:Number.isInteger(ev.assistByIndex)?ev.assistByIndex:null,assistBy:ev.assistBy||null,handler:Number.isInteger(ev.assistByIndex)?ev.assistByIndex:(pi+1)%3,screener:(pi+2)%3,sequence:ei,
playType:ev.playType||choosePlayType(ev.shot||"layup",ei,oi,ti),defender:Number.isInteger(ev.defenderIndex)?ev.defenderIndex:pi,matchups:[0,1,2],
defenseType:((ei+oi+ti)%3===0?"twoOneZone":"manToMan"),blocked:!!ev.blocked,blockedBy:ev.blockedBy||null,blockedByIndex:Number.isInteger(ev.blockedByIndex)?ev.blockedByIndex:null,overtime:true,overtimePeriod:oi+1});
if(ev&&!ev.made&&(ev.type!=="freeThrow"||Number(ev.attempt)>=2||!!ev.andOne||!ev.trip)){
appendOTRebound({team:ti,player:pi,sequence:ei,shot:ev.shot,location:ev.location},0,baseTime);
}
});
(ot&&Array.isArray(ot.defensiveEvents)?ot.defensiveEvents:[]).forEach(function(ev,defenseSequence){
if(!ev||(!ev.stolen&&!ev.turnover))return;
plays.push({q:4+oi,localTime:Math.min(.999,(defenseSequence+1)/((ot&&Array.isArray(ot.scoringEvents)?ot.scoringEvents.length:0)+(ot&&Array.isArray(ot.defensiveEvents)?ot.defensiveEvents.length:0)+1)),
team:ti,player:pi,kind:"turnover",shot:"layup",points:0,made:false,cancelled:true,
stolen:ev.stolen===true,stolenBy:ev.stolenBy||null,
stolenByIndex:Number.isInteger(ev.stolenByIndex)?ev.stolenByIndex:null,
turnoverBy:ev.turnoverBy||null,
turnoverByIndex:Number.isInteger(ev.turnoverByIndex)?ev.turnoverByIndex:null,
scoringType:"ballHandling",defender:Number.isInteger(ev.defenderIndex)?ev.defenderIndex:null,
overtime:true,overtimePeriod:oi+1});
});
});
});
}
/* Regulation and every overtime period share one chronological replay list.
   OT events are gathered by player, so sort by their own period-local time
   before the renderer selects the next visible action. */
plays.sort(function(a,b){return Number(a.q)-Number(b.q)||Number(a.localTime)-Number(b.localTime);});
return plays;
}
function formations(data,t,progress,play,actionPhase){
var result=[],seconds=t/1000,phase=Math.max(0,Math.min(1,actionPhase||0));
var overtimePeriods=Math.max(0,...data.teams.map(function(team){return Math.max(0,...(team.players||[]).map(function(player){return (player.overtime||[]).length;}));}));
var period=play&&play.q!=null?play.q:Math.min(3+overtimePeriods,Math.floor(progress*(4+overtimePeriods)));
var firstHalf=period<2,attack=play?play.team:Math.floor(t/14000)%2;
var baseDir=(attack===0?1:-1)*(firstHalf?1:-1);
var ease=function(v){v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
var mix=function(a,b,v){return a+(b-a)*ease(v);};
/* Coordinates calibrated to the embedded 1200x675 arena photo through
   arenaX()/arenaY(): top-of-arc, wings, corner 3 line and elbow windows.
   A three release always lands on the perimeter side of the painted arc. */
function shotSpotFor(shot,location,rimX,teamDir,wingY){
var loc=String(location||"");
if(shot==="three"){
if(loc==="leftCorner")return {x:rimX-teamDir*288,y:465};
if(loc==="rightCorner")return {x:rimX-teamDir*288,y:209};
if(loc==="leftWing")return {x:rimX-teamDir*320,y:430};
if(loc==="rightWing")return {x:rimX-teamDir*320,y:244};
return {x:rimX-teamDir*350,y:337};
}
/* Jumpers in screen/kick actions are long mid-range pull-ups, set farther
   from the basket than the ordinary elbow marker. */
var midRangeX=rimX-teamDir*(shot==="jumper"?255:220);
if(loc==="leftMid")return {x:midRangeX,y:420};
if(loc==="rightMid")return {x:midRangeX,y:254};
if(loc==="leftElbow")return {x:midRangeX,y:400};
if(loc==="rightElbow")return {x:midRangeX,y:274};
return {x:midRangeX,y:wingY};
}
var laneY=[337,220,454];
var clampX=function(v){return Math.max(105,Math.min(1095,v));};
var clampY=function(v){return Math.max(145,Math.min(535,v));};
 
[attack,1-attack].forEach(function(ti){
var team=data.teams[ti];
var offense=ti===attack,teamDir=offense?baseDir:-baseDir;
(team.players||[]).forEach(function(p,i){
var role=i%3,homeX=teamDir>0?180:1020;
var x,y,baseY=laneY[role],drift=Math.sin(seconds*.7+i*2.1+ti)*9;
if(offense){
/* Three-player spacing uses the full offensive half: handler high, one
player in a corner, and the third on the opposite wing/short corner. */
var basketForOffense=teamDir>0?1030:170;
var startX=basketForOffense-teamDir*(role===0?430:(role===1?650:610));
x=startX;
y=role===0?337:(role===1?210:465);
if(role===1){x-=teamDir*24;y+=Math.sin(seconds*.45+ti)*5;}
if(role===2){x+=teamDir*18;y-=Math.sin(seconds*.42+ti)*5;}
 
if(play&&play.team===ti&&play.kind==="possession"){
var handler=play.handler,screener=play.screener,shooter=play.player;
var third=[0,1,2].filter(function(n){return n!==handler&&n!==screener;})[0];
var rimX=teamDir>0?1075:125,farCornerY=(play.sequence%2===0?505:169),nearCornerY=farCornerY===505?169:505;
var wingY=farCornerY===505?430:244,oppositeWingY=wingY===430?244:430;
var topX=rimX-teamDir*430,screenX=rimX-teamDir*390,rollX=rimX-teamDir*105;
var playType=play.playType||"pickAndRoll";
var shotReleaseSpot=shotSpotFor(play.shot,play.location,rimX,teamDir,wingY);
var spotX,spotY;
/* v5.8.437 — A regular half-court possession has three visible stages:
 advance from the backcourt, establish the half-court set, then execute
 the selected play. Fast breaks keep their existing continuous timing. */
var possessionPhase=playType==="fastBreak"?phase:Math.max(0,Math.min(1,(phase-.22)/.78));
if(play.shot!=="freeThrow"&&playType!=="fastBreak"&&phase<.22){
var bringProgress=ease(phase/.22);
/* A possession immediately following an inbound starts where the
   visible inbound pass was caught, not back in the backcourt. */
var backcourtX=play.fromInbound?600+teamDir*75:(teamDir>0?180:1020);
var entryX=topX;
if(i===handler){
x=mix(backcourtX,entryX,bringProgress);y=337;
}else{
var laneOffset=i===screener?-92:92;
x=mix(backcourtX-teamDir*laneOffset, i===screener?rimX-teamDir*520:rimX-teamDir*115,bringProgress);
y=i===screener?244:430;
}
}else if(play.shot==="freeThrow"){
var lineX=teamDir>0?800:400;
x=i===shooter?lineX:(i===handler?lineX-teamDir*105:lineX-teamDir*165);
y=i===shooter?337:(i===handler?285:389);
}else if(playType==="fastBreak"){
/* Fast break: handler advances first, teammates fill separate lanes,
then attack the rim in a staggered sequence that remains easy to follow. */
/* v5.8.435 — Start the follow-on fast break near the rebound's
 advancing positions. This removes the visible retreat/reset toward
 half court between securing the board and attacking. */
var fbStartX=rimX-teamDir*310,fbLaneX=rimX-teamDir*205,fbFinishX=rimX-teamDir*72;
var fbLaneY=i===handler?337:(i===screener?244:430);
/* The rebounder/outlet (handler) advances the ball with a pass;
   the designated scorer (shooter) catches in stride and attacks the rim. */
if(possessionPhase<.48){
var fbAdvance=ease(possessionPhase/.48);
if(i===handler){x=mix(fbStartX,fbLaneX,fbAdvance);y=337;}
else if(i===shooter){x=mix(fbStartX-teamDir*115,fbLaneX+teamDir*35,fbAdvance);y=337;}
else{x=mix(fbStartX-teamDir*75,fbLaneX-teamDir*95,fbAdvance);y=fbLaneY;}
}else{
var fbFinish=ease((possessionPhase-.48)/.52);
if(i===handler){x=mix(fbLaneX,fbLaneX-teamDir*105,fbFinish);y=337;}
else if(i===shooter){x=mix(fbLaneX+teamDir*35,fbFinishX,fbFinish);y=mix(337,337,fbFinish);}
else{x=mix(fbLaneX-teamDir*95,rimX-teamDir*190,fbFinish);y=mix(fbLaneY,fbLaneY+(i===screener?48:-48),fbFinish);}
}
}else if(playType==="spotUpShooter"){
/* SPOT UP, SHOOTER (3v3):
   Player 1 holds the ball on the right wing, Player 3 is spaced on the
   left wing, and Player 2 sets the screen at the top of the free-throw line.
   The middle defender runs into the screen; Player 3 receives the cross-court
   pass and shoots. Player 2 rolls after setting the screen. */
var spotScreenX=rimX-teamDir*260,spotScreenY=337;
var spotPasserX=rimX-teamDir*470,spotPasserY=244;
var spotShooterStartX=rimX-teamDir*500,spotShooterStartY=430;
var spotCatch=shotSpotFor("three","leftWing",rimX,teamDir,wingY);
if(possessionPhase<.18){
 var spotSet=ease(possessionPhase/.18);
 if(i===handler){x=mix(topX,spotPasserX,spotSet);y=mix(337,spotPasserY,spotSet);}
 else if(i===screener){x=mix(topX-teamDir*105,spotScreenX,spotSet);y=mix(wingY,spotScreenY,spotSet);}
 else{x=mix(rimX-teamDir*520,spotShooterStartX,spotSet);y=mix(farCornerY,spotShooterStartY,spotSet);}
}else if(possessionPhase<.48){
 var spotScreen=ease((possessionPhase-.18)/.30);
 if(i===handler){x=spotPasserX;y=spotPasserY;}
 else if(i===screener){x=spotScreenX;y=spotScreenY;}
 else{x=mix(spotShooterStartX,spotCatch.x,spotScreen*.22);y=mix(spotShooterStartY,spotCatch.y,spotScreen*.22);}
}else if(possessionPhase<.72){
 var spotPass=ease((possessionPhase-.48)/.24);
 if(i===handler){x=spotPasserX;y=spotPasserY;}
 else if(i===screener){x=mix(spotScreenX,rimX-teamDir*105,spotPass);y=mix(spotScreenY,337,spotPass);}
 else{x=mix(spotShooterStartX,spotCatch.x,spotPass);y=mix(spotShooterStartY,spotCatch.y,spotPass);}
}else{
 if(i===handler){x=spotPasserX;y=spotPasserY;}
 else if(i===screener){x=rimX-teamDir*105;y=337;}
 else{x=spotCatch.x;y=spotCatch.y;}
}
}else if(playType==="stopAndPop"){
/* STOP AND POP: the same player who brings the ball up keeps possession,
   advances to the perimeter, plants, and releases without a teammate pass.
   Three-point events settle beyond the arc; jumper events settle at the
   long-range midrange window just inside it. */
var popStartX=topX;
var popRelease=shotSpotFor(play.shot,play.location,rimX,teamDir,wingY);
var popTargetX=play.shot==="three"?popRelease.x:rimX-teamDir*255;
var popTargetY=play.shot==="three"?popRelease.y:(popRelease.y===337?wingY:popRelease.y);
if(i===handler){
 if(possessionPhase<.72){
  var popAdvance=ease(possessionPhase/.72);
  x=mix(popStartX,popTargetX,popAdvance);y=mix(337,popTargetY,popAdvance);
 }else{x=popTargetX;y=popTargetY;}
}else if(i===screener){
 x=mix(popStartX-teamDir*105,rimX-teamDir*115,ease(Math.min(1,possessionPhase/.45)));
 y=nearCornerY;
}else{
 x=mix(popStartX-teamDir*70,rimX-teamDir*390,ease(Math.min(1,possessionPhase/.45)));
 y=farCornerY;
}
}else if(playType==="isoDrive"){
/* Isolation: the scorer controls the top, teammates clear to opposite
corners and keep the driving lane open instead of following the ball. */
var isoStartX=rimX-teamDir*445,isoDriveX=rimX-teamDir*92;
if(i===shooter){
if(possessionPhase<.24){x=isoStartX;y=337;}
else if(possessionPhase<.70){
var isoAttack=ease((possessionPhase-.24)/.46);
x=mix(isoStartX,isoDriveX,isoAttack);
y=mix(337,337+(play.sequence%2===0?-30:30)*Math.sin(isoAttack*Math.PI),isoAttack);
}else{
var isoFinish=ease((possessionPhase-.70)/.30);
x=mix(isoDriveX,rimX-teamDir*42,isoFinish);y=337;
}
}else{
x=rimX-teamDir*115+(i===handler?-teamDir*10:teamDir*10);
y=i===screener?505:169;
}
}else if(playType==="pickAndRoll"){
/* HIGH PICK-AND-ROLL: the screener arrives above the arc, makes contact,
rolls hard down the lane, and the third player lifts as a kick-out outlet. */
var pnrCornerX=rimX-teamDir*115,pnrSlotX=rimX-teamDir*355;
if(possessionPhase<.20){
var pnrSet=ease(possessionPhase/.20);
if(i===handler){x=mix(topX,topX, pnrSet);y=337;}
else if(i===screener){x=mix(topX-teamDir*105,screenX,pnrSet);y=mix(wingY,337,pnrSet);}
else{x=mix(rimX-teamDir*520,pnrCornerX,pnrSet);y=farCornerY;}
}else if(possessionPhase<.42){
var pnrUse=ease((possessionPhase-.20)/.22);
if(i===handler){x=mix(topX,topX+teamDir*95,pnrUse);y=mix(337,wingY===430?375:299,pnrUse);}
else if(i===screener){x=screenX;y=337;}
else{x=mix(pnrCornerX,pnrSlotX,pnrUse);y=mix(farCornerY,farCornerY===505?455:219,pnrUse);}
}else if(possessionPhase<.70){
var pnrRoll=ease((possessionPhase-.42)/.28);
if(i===handler){x=mix(topX+teamDir*95,rimX-teamDir*190,pnrRoll);y=mix(wingY===430?375:299,337,pnrRoll);}
else if(i===screener){x=mix(screenX,rollX,pnrRoll);y=mix(337,337+(farCornerY===505?1:-1)*28,pnrRoll);}
else{x=pnrSlotX;y=farCornerY===505?455:219;}
}else{
var pnrFinish=ease((possessionPhase-.70)/.30);
if(i===handler){x=mix(rimX-teamDir*190,rimX-teamDir*90,pnrFinish);y=337;}
else if(i===screener){x=mix(rollX,rimX-teamDir*48,pnrFinish);y=mix(337+(farCornerY===505?1:-1)*28,337,pnrFinish);}
else{x=pnrSlotX;y=farCornerY===505?455:219;}
}
}else if(playType==="screenCurveThree"||(playType==="offBallScreen"&&play.shot==="three")){
/* SCREEN-CURVE THREE: the designated shooter curls around an outside
   screen, receives the pass on the perimeter, and stays planted there.
   This action never sends the shooter through the paint or toward the rim. */
var curveStartX=rimX-teamDir*555;
var curveScreenX=rimX-teamDir*455;
var curveCatchX=shotReleaseSpot.x;
var curveCatchY=shotReleaseSpot.y;
var curveScreenY=curveCatchY<337?244:(curveCatchY>337?430:337);
var curveWeakY=curveCatchY<337?465:209;
if(possessionPhase<.22){
 var curveSet=ease(possessionPhase/.22);
 if(i===shooter){x=curveStartX;y=farCornerY;}
 else if(i===screener){x=mix(rimX-teamDir*535,curveScreenX,curveSet);y=mix(curveScreenY,curveScreenY,curveSet);}
 else{x=rimX-teamDir*115;y=curveWeakY;}
}else if(possessionPhase<.52){
 var curve=ease((possessionPhase-.22)/.30);
 if(i===shooter){x=mix(curveStartX,curveCatchX,curve);y=mix(farCornerY,curveCatchY,curve);}
 else if(i===screener){x=curveScreenX;y=curveScreenY;}
 else{x=rimX-teamDir*115;y=curveWeakY;}
}else{
 if(i===shooter){x=curveCatchX;y=curveCatchY;}
 else if(i===screener){x=curveScreenX-teamDir*24;y=curveScreenY;}
 else{x=rimX-teamDir*115;y=curveWeakY;}
}
}else if(playType==="offBallScreen"||playType==="screenForThree"){
/* Shooter curls tightly around a planted screener while the third player holds weak-side spacing. */
var shooterStartX=rimX-teamDir*575,screenSpotX=rimX-teamDir*455;
var catchX=play.shot==="three"||play.shot==="jumper"?shotReleaseSpot.x:rimX-teamDir*345;
var catchY=play.shot==="three"||play.shot==="jumper"?shotReleaseSpot.y:wingY;
if(possessionPhase<.25){
var setupScreen=ease(possessionPhase/.25);
if(i===shooter){x=shooterStartX;y=farCornerY;}
else if(i===screener){x=mix(rimX-teamDir*520,screenSpotX,setupScreen);y=mix(wingY,wingY+14,setupScreen);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else if(possessionPhase<.53){
var curl=ease((possessionPhase-.25)/.28);
if(i===shooter){x=mix(shooterStartX,catchX,curl);y=mix(farCornerY,wingY,curl);}
else if(i===screener){x=screenSpotX;y=wingY+14+20*curl;}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else if(possessionPhase<.78){
var receive=ease((possessionPhase-.53)/.25);
if(i===shooter){x=mix(catchX,catchX,receive);y=mix(wingY,catchY,receive);}
else if(i===screener){x=mix(screenSpotX,screenSpotX-teamDir*35,receive);y=mix(wingY+34,wingY+44,receive);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else{
x=i===shooter?catchX:(i===screener?screenSpotX-teamDir*35:rimX-teamDir*115);
y=i===shooter?catchY:(i===screener?wingY+44:nearCornerY);
}
}else if(playType==="giveAndGo"){
/* MOTION / GIVE-AND-GO: pass to the wing, make a sharp basket cut,
receive the return in stride; weak-side teammate drifts to a passing window. */
var giveWingX=rimX-teamDir*405,giveReturnX=rimX-teamDir*95;
if(possessionPhase<.27){
var giveEntry=ease(possessionPhase/.27);
if(i===handler){x=mix(topX,topX-teamDir*28,giveEntry);y=337;}
else if(i===screener){x=mix(rimX-teamDir*555,giveWingX,giveEntry);y=mix(wingY,wingY,giveEntry);}
else{x=rimX-teamDir*115;y=farCornerY;}
}else if(possessionPhase<.64){
var giveCut=ease((possessionPhase-.27)/.37);
if(i===handler){x=mix(topX-teamDir*28,giveReturnX,giveCut);y=mix(337,337+(farCornerY===505?1:-1)*20,giveCut);}
else if(i===screener){x=giveWingX;y=wingY;}
else{x=mix(rimX-teamDir*115,rimX-teamDir*185,giveCut);y=mix(farCornerY,farCornerY===505?455:219,giveCut);}
}else{
var giveFinish=ease((possessionPhase-.64)/.36);
if(i===handler){x=mix(giveReturnX,rimX-teamDir*48,giveFinish);y=mix(337+(farCornerY===505?1:-1)*20,337,giveFinish);}
else if(i===screener){x=mix(giveWingX,rimX-teamDir*365,giveFinish);y=wingY;}
else{x=rimX-teamDir*185;y=farCornerY===505?455:219;}
}
}else if(playType==="postUpKick"){
/* POST-UP KICK ENDINGS: a jumper is received at a long mid-range
   window; a three is received beyond the arc. Neither kick ending rolls
   the shooter all the way to the rim. */
var postEntryX=rimX-teamDir*135,postWingX=rimX-teamDir*390;
var postY=farCornerY===505?390:284;
var postKick=play.shot==="jumper"||play.shot==="three";
var postRelease=postKick?shotSpotFor(play.shot,play.location,rimX,teamDir,wingY):null;
var postTargetX=postKick?(play.shot==="jumper"?rimX-teamDir*255:postRelease.x):rimX-teamDir*48;
var postTargetY=postKick?(play.shot==="jumper"?(postRelease.y===wingY?wingY:postRelease.y):postRelease.y):337;
if(possessionPhase<.24){
var postSet=ease(possessionPhase/.24);
if(i===handler){x=topX;y=337;}
else if(i===shooter){x=mix(rimX-teamDir*420,postEntryX,postSet);y=mix(wingY,postY,postSet);}
else{x=mix(rimX-teamDir*520,postWingX,postSet);y=farCornerY;}
}else if(possessionPhase<.48){
var postFeed=ease((possessionPhase-.24)/.24);
if(i===handler){x=mix(topX,rimX-teamDir*300,postFeed);y=337;}
else if(i===shooter){x=postEntryX;y=postY;}
else{x=postWingX;y=farCornerY;}
}else if(possessionPhase<.78){
var postMove=ease((possessionPhase-.48)/.30);
if(i===handler){x=mix(rimX-teamDir*300,rimX-teamDir*355,postMove);y=mix(337,farCornerY===505?430:244,postMove);}
else if(i===shooter){x=mix(postEntryX,postTargetX,postMove);y=mix(postY,postTargetY,postMove);}
else{x=mix(postWingX,rimX-teamDir*300,postMove);y=farCornerY;}
}else{
if(i===shooter){x=postTargetX;y=postTargetY;}
else if(i===handler){x=rimX-teamDir*355;y=farCornerY===505?430:244;}
else{x=rimX-teamDir*300;y=farCornerY;}
}
}else if(playType==="driveAndKick"){
/* Drive-and-kick: the handler attacks the lane, then kicks to the
   designated shooter. Three-point shots settle outside the arc; jumpers
   settle at a long mid-range catch window. Layups/dunks remain rim finishes. */
var driveStartX=topX,driveFinishX=rimX-teamDir*105,kickSpotX=rimX-teamDir*385;
var isKickShot=play.shot==="three"||play.shot==="jumper";
var isPerimeterKick=play.shot==="three";
var driver=isKickShot?handler:shooter;
var outlet=isKickShot?shooter:handler;
var kickRelease=play.shot==="jumper"?shotSpotFor("jumper",play.location,rimX,teamDir,wingY):null;
var kickFinishX=isPerimeterKick?shotSpotFor("three",play.location,rimX,teamDir,wingY).x:(play.shot==="jumper"?rimX-teamDir*255:kickSpotX);
var kickFinishY=isPerimeterKick?shotSpotFor("three",play.location,rimX,teamDir,wingY).y:(play.shot==="jumper"&&kickRelease.y!==wingY?kickRelease.y:wingY);
if(possessionPhase<.25){
var driveSet=ease(possessionPhase/.25);
if(i===driver){x=driveStartX;y=337;}
else if(i===outlet){x=mix(rimX-teamDir*520,kickSpotX,driveSet);y=mix(farCornerY,wingY,driveSet);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else if(possessionPhase<.66){
var driveAttack=ease((possessionPhase-.25)/.41);
if(i===driver){x=mix(driveStartX,driveFinishX,driveAttack);y=mix(337,337+(farCornerY===505?1:-1)*24,driveAttack);}
else if(i===outlet){x=mix(kickSpotX,isPerimeterKick?rimX-teamDir*355:kickSpotX,driveAttack);y=wingY;}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else{
var driveFinish=ease((possessionPhase-.66)/.34);
if(i===driver){x=mix(driveFinishX,isKickShot?rimX-teamDir*145:rimX-teamDir*42,driveFinish);y=337;}
else if(i===outlet){x=mix(isPerimeterKick?rimX-teamDir*355:kickSpotX,kickFinishX,driveFinish);y=mix(wingY,kickFinishY,driveFinish);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}
}else if(playType==="backdoorCut"){
/* THREE-PLAYER BACKDOOR: the cutter sells the wing, then darts behind
  the defender to the rim; handler delivers the pass and the third player
  keeps the weak-side defender occupied with perimeter spacing. */
var cutWingX=rimX-teamDir*405,cutRimX=rimX-teamDir*55;
if(possessionPhase<.30){
var cutSet=ease(possessionPhase/.30);
if(i===handler){x=topX;y=337;}
else if(i===shooter){x=mix(rimX-teamDir*540,cutWingX,cutSet);y=mix(farCornerY,wingY,cutSet);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else if(possessionPhase<.68){
var cutGo=ease((possessionPhase-.30)/.38);
if(i===handler){x=mix(topX,rimX-teamDir*315,cutGo);y=337;}
else if(i===shooter){x=mix(cutWingX,cutRimX,cutGo);y=mix(wingY,337+(farCornerY===505?1:-1)*16,cutGo);}
else{x=rimX-teamDir*115;y=nearCornerY;}
}else{
var cutFinish=ease((possessionPhase-.68)/.32);
if(i===handler){x=mix(rimX-teamDir*315,rimX-teamDir*350,cutFinish);y=337;}
else if(i===shooter){x=mix(cutRimX,rimX-teamDir*38,cutFinish);y=337;}
else{x=rimX-teamDir*115;y=nearCornerY;}
}
}else if(playType==="hornsMotion"){
/* HORNS: handler starts high with the screener at an elbow. The elbow
action flows into a handoff/drive while the third player holds weak-side width. */
var hornsElbowX=rimX-teamDir*350,hornsElbowY=farCornerY===465?405:269;
if(possessionPhase<.30){
var hornsSet=ease(possessionPhase/.30);
if(i===handler){x=topX;y=337;}
else if(i===screener){x=mix(topX-teamDir*80,hornsElbowX,hornsSet);y=mix(wingY,hornsElbowY,hornsSet);}
else{x=mix(rimX-teamDir*520,rimX-teamDir*115,hornsSet);y=farCornerY;}
}else if(possessionPhase<.56){
var hornsHandoff=ease((possessionPhase-.30)/.26);
if(i===handler){x=mix(topX,hornsElbowX+teamDir*42,hornsHandoff);y=mix(337,hornsElbowY,hornsHandoff);}
else if(i===screener){x=mix(hornsElbowX,hornsElbowX+teamDir*72,hornsHandoff);y=mix(hornsElbowY,337,hornsHandoff);}
else{x=rimX-teamDir*115;y=farCornerY;}
}else if(possessionPhase<.80){
var hornsAttack=ease((possessionPhase-.56)/.24);
 
if(i===handler){x=mix(hornsElbowX+teamDir*42,rimX-teamDir*155,hornsAttack);y=mix(hornsElbowY,337,hornsAttack);}
else if(i===screener){x=mix(hornsElbowX+teamDir*72,rimX-teamDir*75,hornsAttack);y=mix(337,337,hornsAttack);}
else{x=rimX-teamDir*115;y=farCornerY;}
}else{
var hornsFinish=ease((possessionPhase-.80)/.20);
if(i===handler){x=mix(rimX-teamDir*155,rimX-teamDir*85,hornsFinish);y=337;}
else if(i===screener){x=mix(rimX-teamDir*75,rimX-teamDir*52,hornsFinish);y=337;}
else{x=rimX-teamDir*115;y=farCornerY;}
}
}else if(playType==="fiveOutMotion"){
/* TRUE THREE-PLAYER FIVE-OUT ADAPTATION:
   handler at the top, one wing sets a screen, and the third player keeps
   opposite-side width. The screener slips/rolls after contact while the
   weak-side player relocates to preserve a passing lane. */
var fiveTopX=rimX-teamDir*430;
var fiveWingX=rimX-teamDir*405;
var fiveWeakX=rimX-teamDir*485;
var fiveScreenX=rimX-teamDir*350;
var fiveSlipX=rimX-teamDir*135;
var fiveFarY=farCornerY, fiveNearY=nearCornerY;
if(possessionPhase<.22){
 var fiveSet=ease(possessionPhase/.22);
 if(i===handler){x=fiveTopX;y=337;}
 else if(i===screener){x=mix(rimX-teamDir*555,fiveWingX,fiveSet);y=mix(fiveNearY,wingY,fiveSet);}
 else{x=mix(rimX-teamDir*520,fiveWeakX,fiveSet);y=fiveFarY;}
}else if(possessionPhase<.48){
 var fiveScreen=ease((possessionPhase-.22)/.26);
 if(i===handler){x=mix(fiveTopX,fiveTopX+teamDir*75,fiveScreen);y=mix(337,wingY===430?370:304,fiveScreen);}
 else if(i===screener){x=mix(fiveWingX,fiveScreenX,fiveScreen);y=mix(wingY,337,fiveScreen);}
 else{x=mix(fiveWeakX,rimX-teamDir*430,fiveScreen);y=mix(fiveFarY,fiveFarY===505?455:219,fiveScreen);}
}else if(possessionPhase<.76){
 var fiveRead=ease((possessionPhase-.48)/.28);
 if(i===handler){x=mix(fiveTopX+teamDir*75,rimX-teamDir*190,fiveRead);y=mix(wingY===430?370:304,337,fiveRead);}
 else if(i===screener){x=mix(fiveScreenX,fiveSlipX,fiveRead);y=mix(337,337+(fiveFarY===505?1:-1)*24,fiveRead);}
 else{x=mix(rimX-teamDir*430,rimX-teamDir*390,fiveRead);y=fiveFarY===505?455:219;}
}else{
 /* Five-out stays outside: no screener roll or handler drive to the rim. */
 var fiveFinish=ease((possessionPhase-.76)/.24);
 if(i===handler){x=mix(rimX-teamDir*190,rimX-teamDir*255,fiveFinish);y=337;}
 else if(i===screener){x=mix(fiveSlipX,rimX-teamDir*355,fiveFinish);y=mix(337+(fiveFarY===505?1:-1)*24,wingY,fiveFinish);}
 else{x=rimX-teamDir*390;y=fiveFarY===505?455:219;}
}
}else{
/* Safe three-player fallback spacing; never add a fourth/fifth court role. */
var spread=ease(possessionPhase);
var targets=[[topX,337],[rimX-teamDir*430,wingY],[rimX-teamDir*430,oppositeWingY]];
var target=targets[i]||targets[0];
x=mix(startX,target[0],spread);y=mix(role===0?337:(role===1?170:505),target[1],spread);
}
}else if(play&&play.kind==="rebound"){
/* Rebound possession: secure at the missed-shot rim, then outlet/advance. */
var rb=ease(phase);
var shotDirection=(play.shotTeam===0?1:-1)*(Number(play.shotQ)<2?1:-1);
/* Offensive boards retain the same attack direction; defensive boards reverse it. */
var reboundDirection=play.team===play.shotTeam?shotDirection:-shotDirection;
var reboundRim=shotDirection>0?1084:116;
var reboundLane=role===0?0:(role===1?-1:1);
var securedX=reboundRim+reboundDirection*(i===play.player?42:(role===0?105:145));
var transitionX=reboundRim+reboundDirection*(i===play.player?310:(role===0?390:345));
var transitionY=337+reboundLane*(role===0?0:95);
var reboundDefender=Number.isInteger(play.reboundDefender)?play.reboundDefender:(play.player%3);
var isOffensiveRebounder=ti===play.team&&i===play.player;
var isDefensiveRebounder=ti!==play.team&&i===reboundDefender;
if(phase<.43){
if(isOffensiveRebounder){
x=mix(x,securedX,rb);y=mix(y,337,rb);
y-=Math.sin(phase/.43*Math.PI)*31;
}else if(isDefensiveRebounder){
x=mix(x,reboundRim-reboundDirection*72,rb);
y=mix(y,337,rb);
}else{
/* The remaining four players stay spaced outside the rebound contest. */
var holdX=ti===play.team?reboundRim-reboundDirection*205:reboundRim+reboundDirection*205;
var holdY=role===0?337:(role===1?188:486);
x=mix(x,holdX,rb*.42);y=mix(y,holdY,rb*.42);
}
}else{
var advance=ease((phase-.43)/.57);
var offensiveBoard=play.team===play.shotTeam;
var outletX=Number.isFinite(Number(play.outletX))?Number(play.outletX):600+reboundDirection*70;
if(ti===play.team&&offensiveBoard){
var isOutlet=play.outletMode==="pass"&&i===play.outletTarget;
var resetX=isOutlet?outletX:(isOffensiveRebounder?outletX-reboundDirection*92:outletX-reboundDirection*165);
var resetY=isOutlet?337:(isOffensiveRebounder?337:(role===1?258:416));
x=mix(x,resetX,advance);
y=mix(y,resetY,advance);
}else if(ti===play.team){
if(isOffensiveRebounder){
x=mix(securedX,transitionX,advance);
y=mix(337+reboundLane*24,transitionY,advance);
}else{
x=mix(x,reboundRim-reboundDirection*205,advance*.55);
y=mix(y,role===1?188:486,advance*.55);
}
}else if(isDefensiveRebounder){
x=mix(reboundRim-reboundDirection*72,reboundRim+reboundDirection*175,advance);
y=mix(337,337+reboundLane*65,advance);
}else{
x=mix(x,reboundRim+reboundDirection*230,advance*.55);
y=mix(y,role===1?188:486,advance*.55);
}
}
}
}else{
/* Defense stays between its matchup and the basket, then closes out or boxes out. */
var defendBasket=baseDir>0?1030:170;
/* Defenders occupy distinct lanes instead of collapsing around mid-court. */
x=defendBasket-baseDir*(role===0?360:(role===1?520:500));
y=role===0?337:(role===1?190:484);
if(role===2)x-=baseDir*35;
if(play&&play.team===attack&&play.kind==="possession"&&play.fastBreak){
/* Transition defenders retreat to the basket side of their matchups. */
var attackDir=baseDir,defenseRim=attackDir>0?1030:170;
var fbDefender=result.find(function(a){return a.ti===play.team&&a.index===i;});
var fbTargetX=fbDefender?fbDefender.x+attackDir*58:defenseRim-attackDir*300;
fbTargetX=attackDir>0?Math.min(defenseRim-52,fbTargetX):Math.max(defenseRim+52,fbTargetX);
var fbTargetY=fbDefender?fbDefender.y:laneY[role];
var fbDefProgress=ease(Math.min(1,phase/.72));
x=mix(x,fbTargetX,fbDefProgress);
y=mix(y,fbTargetY,fbDefProgress);
}else if(play&&play.team===attack&&play.kind==="possession"&&play.defenseType==="twoOneZone"){
/* v5.8.463 — REACTIVE 2-1 ZONE:
  The middle defender protects the paint, then steps toward a ball-handler
  who penetrates. The two perimeter defenders split the nearest available
  offensive players and close out toward them, rather than holding fixed spots. */
var zoneRimX=baseDir>0?1030:170;
var zoneTopX=zoneRimX-baseDir*305;
var zoneWingY=i===0?238:436;
var zoneAnchorX=zoneRimX-baseDir*118;
var zoneAnchorY=337;
var zoneBallActor=result.find(function(a){return a.ti===play.team&&a.index===play.handler;});
var zoneOffense=result.filter(function(a){return a.ti===play.team;});
var zoneBallDistance=zoneBallActor?Math.abs(zoneRimX-zoneBallActor.x):999;
/* A drive is recognized when the handler penetrates the paint-side lane. */
var zoneIsDrive=!!zoneBallActor&&phase>.28&&zoneBallDistance<330&&Math.abs(zoneBallActor.y-337)<155;
var zoneDriveProgress=ease(Math.min(1,Math.max(0,(phase-.28)/.48)));
if(role===2){
 /* The middle defender leaves the anchor only to help on the actual drive. */
 x=zoneAnchorX;
 y=zoneAnchorY;
 if(zoneIsDrive){
   var helpX=zoneBallActor.x-baseDir*42;
   var helpY=zoneBallActor.y+(zoneBallActor.y<337?18:-18);
   x=mix(zoneAnchorX,helpX,zoneDriveProgress*.88);
   y=mix(zoneAnchorY,helpY,zoneDriveProgress*.88);
 }
}else{
 /* On a drive, leave the handler to the middle helper. Otherwise, each
    perimeter defender closes out to the nearest unclaimed attacker. */
 var zoneCandidates=zoneOffense.filter(function(a){return !zoneIsDrive||!zoneBallActor||a.index!==zoneBallActor.index;});
 if(!zoneCandidates.length)zoneCandidates=zoneOffense.slice();
 var zoneDefenderHomes=[{x:zoneTopX,y:238},{x:zoneTopX,y:436}];
 var zoneHome=zoneDefenderHomes[role]||zoneDefenderHomes[0];
 var zoneAssigned=null;
 var zoneBest=Infinity;
 zoneCandidates.forEach(function(candidate){
   var dx=candidate.x-zoneHome.x,dy=candidate.y-zoneHome.y;
   var distance=dx*dx+dy*dy;
   /* Role 1 avoids the player already assigned to role 0. */
   if(role===1){
     var otherHome=zoneDefenderHomes[0],otherBest=Infinity,otherAssigned=null;
     zoneCandidates.forEach(function(other){
       var odx=other.x-otherHome.x,ody=other.y-otherHome.y,od=odx*odx+ody*ody;
       if(od<otherBest){otherBest=od;otherAssigned=other;}
     });
     if(otherAssigned&&candidate.index===otherAssigned.index&&zoneCandidates.length>1)return;
   }
   if(distance<zoneBest){zoneBest=distance;zoneAssigned=candidate;}
 });
 var markX=zoneAssigned?zoneAssigned.x-baseDir*34:zoneTopX;
 var markY=zoneAssigned?zoneAssigned.y:zoneWingY;
 var closeout=ease(Math.min(1,Math.max(0,(phase-.12)/.58)));
 x=mix(zoneHome.x,markX,closeout);
 y=mix(zoneHome.y,markY,closeout);
}
}else if(play&&play.team===attack&&play.kind==="possession"){
var rimX=baseDir>0?1030:170;
var offenseTeam=data.teams[play.team],offenseCount=(offenseTeam.players||[]).length;
var matchupIndex=(i<offenseCount?i:role)%Math.max(1,offenseCount);
var offenseActor=result.find(function(a){return a.ti===play.team&&a.index===matchupIndex;});
var matchX=offenseActor?offenseActor.x+baseDir*34:rimX-baseDir*360;
var matchupY=offenseActor?offenseActor.y:laneY[role];
if(play.shot==="freeThrow"){
var ftLine=baseDir>0?800:400;
x=ftLine+baseDir*(role===0?52:role===1?88:125);
y=role===0?278:(role===1?396:337);
}else if(["pickAndRoll","hornsMotion","giveAndGo","postUpKick","driveAndKick","backdoorCut","spotUpShooter"].indexOf(play.playType)>=0){
/* Set-aware man defense: defenders stay attached to their assigned
offensive player, navigate the screen/cut, and help only when the
action requires it. This changes positioning/animation only. */
var setType=play.playType;
var assignedIndex=matchupIndex;
var assignedActor=result.find(function(a){return a.ti===play.team&&a.index===assignedIndex;});
var handlerDef=(assignedIndex===play.handler);
var screenerDef=(assignedIndex===play.screener);
var cutterDef=(assignedIndex===play.player);
var assignedX=assignedActor?assignedActor.x:matchX+baseDir*34;
var assignedY=assignedActor?assignedActor.y:matchupY;
var goalSideX=assignedX-teamDir*27;
var phaseEase=ease(Math.min(1,phase/.22));
if(setType==="pickAndRoll"){
if(phase<.20){
x=mix(x,goalSideX,phaseEase);y=mix(y,assignedY,phaseEase);
}else if(phase<.42){
var pnrScreen=ease((phase-.20)/.22);
if(handlerDef){
/* On-ball defender goes over the high screen and trails the guard. */
x=mix(goalSideX,assignedX-teamDir*48,pnrScreen);
y=mix(assignedY,assignedY+(assignedY<337?22:-22),pnrScreen);
}else if(screenerDef){
/* Screen defender steps up to contain the drive before recovering. */
x=mix(goalSideX,assignedX-teamDir*68,pnrScreen);
y=mix(assignedY,337,pnrScreen);
}else{x=mix(x,goalSideX,pnrScreen);y=mix(y,assignedY,pnrScreen);}
}else if(phase<.70){
var pnrRecover=ease((phase-.42)/.28);
if(screenerDef){
/* Recover with the rolling screener toward the paint. */
x=mix(assignedX-teamDir*68,goalSideX,pnrRecover);
y=mix(337,assignedY,pnrRecover);
}else if(handlerDef){
x=mix(assignedX-teamDir*48,goalSideX,pnrRecover);
y=mix(assignedY+(assignedY<337?22:-22),assignedY,pnrRecover);
}else{x=mix(x,goalSideX,pnrRecover);y=mix(y,assignedY,pnrRecover);}
}else{
var pnrClose=ease((phase-.70)/.30);
var closeTarget=assignedIndex===play.player?[assignedX-teamDir*18,assignedY]:[assignedX-teamDir*34,assignedY];
x=mix(goalSideX,closeTarget[0],pnrClose);y=mix(assignedY,closeTarget[1],pnrClose);
}
}else if(setType==="hornsMotion"){
if(phase<.30){
x=mix(x,goalSideX,ease(phase/.30));y=mix(y,assignedY,ease(phase/.30));
}else if(phase<.56){
var hornsAction=ease((phase-.30)/.26);
if(handlerDef){x=mix(goalSideX,assignedX-teamDir*38,hornsAction);y=mix(assignedY,337,hornsAction);}
else if(screenerDef){x=mix(goalSideX,assignedX-teamDir*58,hornsAction);y=mix(assignedY,337+(assignedY<337?18:-18),hornsAction);}
else{x=mix(x,goalSideX,hornsAction);y=mix(y,assignedY,hornsAction);}
}else{
var hornsRecover=ease((phase-.56)/.44);
x=mix(matchX,goalSideX,hornsRecover);y=mix(matchupY,assignedY,hornsRecover);
if(assignedIndex===play.player&&phase>.80){x=mix(x,assignedX-teamDir*18,ease((phase-.80)/.20));}
}
}else if(setType==="giveAndGo"){
/* Give-and-go: deny the return lane, then turn and chase the cutter. */
if(phase<.27){x=mix(x,goalSideX,ease(phase/.27));y=mix(y,assignedY,ease(phase/.27));}
else if(phase<.64){var giveDefense=ease((phase-.27)/.37);if(handlerDef){x=mix(goalSideX,assignedX-teamDir*22,giveDefense);y=mix(assignedY,assignedY+(assignedY<337?12:-12),giveDefense);}else if(screenerDef){x=mix(goalSideX,assignedX-teamDir*42,giveDefense);y=assignedY;}else{x=mix(x,goalSideX,giveDefense);y=mix(y,assignedY,giveDefense);}}
else{var giveChase=ease((phase-.64)/.36);x=mix(goalSideX,assignedX-teamDir*18,giveChase);y=mix(assignedY,assignedY,giveChase);}
}else if(setType==="postUpKick"){
/* Post defender fronts/leans on the low-post scorer; weak-side defender
  shades toward the passing lane without abandoning the perimeter. */
if(assignedIndex===play.player){var postBody=ease(Math.min(1,phase/.72));x=mix(goalSideX,assignedX-teamDir*34,postBody);y=mix(assignedY,assignedY+(assignedY<337?14:-14),postBody);}
else if(phase>.48&&assignedIndex!==play.handler){var postHelp=ease((phase-.48)/.32);x=mix(goalSideX,assignedX-teamDir*52,postHelp*.55);y=mix(assignedY,assignedY+(assignedY<337?18:-18),postHelp*.55);}
else{x=mix(x,goalSideX,ease(Math.min(1,phase/.30)));y=mix(y,assignedY,ease(Math.min(1,phase/.30)));}
}else if(setType==="driveAndKick"){
if(handlerDef&&phase<.68){var driveContain=ease(phase/.68);x=mix(goalSideX,assignedX+teamDir*24,driveContain);y=mix(assignedY,337,driveContain);}
else if(phase>=.48&&assignedIndex!==play.player){var kickClose=ease((phase-.48)/.42);x=mix(goalSideX,assignedX-teamDir*28,kickClose);y=mix(assignedY,assignedY,kickClose);}
else{x=mix(x,goalSideX,ease(Math.min(1,phase/.35)));y=mix(y,assignedY,ease(Math.min(1,phase/.35)));}
}else if(setType==="backdoorCut"){
if(assignedIndex===play.player&&phase>=.30){var cutChase=ease(Math.min(1,(phase-.30)/.58));x=mix(goalSideX,assignedX-teamDir*18,cutChase);y=mix(assignedY,assignedY,cutChase);}
else if(handlerDef){var denyPass=ease(Math.min(1,phase/.68));x=mix(goalSideX,assignedX-teamDir*30,denyPass);y=mix(assignedY,337,denyPass);}
else{x=mix(x,goalSideX,ease(Math.min(1,phase/.35)));y=mix(y,assignedY,ease(Math.min(1,phase/.35)));}
}else if(setType==="spotUpShooter"){
/* Matchups are index-aligned: defender 1 stays on passer 1;
   the middle defender (guarding screener 2) runs directly into the screen;
   defender 3 closes out hard to shooter 3 after the pass. */
if(handlerDef){
 x=mix(x,assignedX+baseDir*24,ease(Math.min(1,phase/.32)));
 y=mix(y,assignedY,ease(Math.min(1,phase/.32)));
}else if(screenerDef){
 var runIntoScreen=ease(Math.min(1,Math.max(0,(phase-.12)/.40)));
 var screenContactX=rimX-baseDir*260;
 x=mix(x,screenContactX-baseDir*8,runIntoScreen);
 y=mix(y,337,runIntoScreen);
}else if(cutterDef){
 var spotClose=ease(Math.min(1,Math.max(0,(phase-.48)/.42)));
 x=mix(goalSideX,assignedX+baseDir*24,spotClose);
 y=mix(assignedY,assignedY,spotClose);
}
}
}else if(play.playType==="isoDrive"){
var isOnBall=(i===play.defender);
var isoHelpTarget=rimX-baseDir*(role===1?245:275);
var isoHelpY=337+(role===1?-78:78);
if(phase<.24){
var isoMatch=ease(phase/.24);
x=mix(x,matchX,isoMatch);y=mix(laneY[role],matchupY,isoMatch);
}else if(isOnBall&&phase<.72){
var contain=ease((phase-.24)/.48);
x=mix(matchX,matchX+baseDir*22,contain);
y=mix(matchupY,337+(matchupY-337)*.22,contain);
}else if(isOnBall){
var bodyUp=ease((phase-.72)/.28);
x=mix(matchX+baseDir*22,rimX-baseDir*52,bodyUp);
y=mix(matchupY,337,bodyUp);
}else{
var helpAmount=phase<.55?0:ease((phase-.55)/.45);
x=mix(matchX,isoHelpTarget,helpAmount*.58);
y=mix(matchupY,isoHelpY,helpAmount*.58);
}
}else if(phase<.38){
var slide=ease(phase/.38);
x=mix(x,matchX,slide);
y=mix(laneY[role],matchupY,slide);
}else if(phase<.65){
var help=ease((phase-.38)/.27);
x=mix(matchX,rimX-baseDir*(role===0?220:role===1?315:285),help);
y=mix(matchupY,337+(role-1)*42,help);
}else{
var contest=ease((phase-.65)/.35);
var target=play.location||"paint";
var spotMap={leftCorner:[baseDir>0?940:260,505],rightCorner:[baseDir>0?940:260,169],
leftWing:[baseDir>0?825:375,455],rightWing:[baseDir>0?825:375,219],topKey:[600,337],
leftMid:[baseDir>0?845:355,420],rightMid:[baseDir>0?845:355,254],paint:[baseDir>0?970:230,337],
leftElbow:[baseDir>0?850:350,400],rightElbow:[baseDir>0?850:350,274]};
var shotTarget=spotMap[target]||spotMap.paint;
if(i===play.defender){x=mix(rimX-baseDir*(role===0?220:role===1?315:285),shotTarget[0]-baseDir*18,contest);y=mix(337+(role-1)*42,shotTarget[1],contest);}
else{x=mix(rimX-baseDir*(role===0?220:role===1?315:285),shotTarget[0]-baseDir*105,contest);y=mix(337+(role-1)*42,shotTarget[1]+(role-1)*34,contest);}
}
}else if(play&&play.kind==="rebound"){
var shotDirection=(play.shotTeam===0?1:-1)*(Number(play.shotQ)<2?1:-1);
var reboundDirection=play.team===play.shotTeam?shotDirection:-shotDirection;
var rebBasket=shotDirection>0?1084:116,box=ease(phase);
var lane=role===0?0:(role===1?-1:1),attackDirection=reboundDirection;
var reboundDefender=Number.isInteger(play.reboundDefender)?play.reboundDefender:(play.player%3);
var isOffensiveRebounder=ti===play.team&&i===play.player;
var isDefensiveRebounder=ti!==play.team&&i===reboundDefender;
if(phase<.38){
if(isOffensiveRebounder){
x=mix(x,rebBasket-reboundDirection*38,box);
y=mix(y,337,box);
y-=Math.sin(phase/.38*Math.PI)*31;
}else if(isDefensiveRebounder){
x=mix(x,rebBasket-reboundDirection*72,box);
y=mix(y,337,box);
}else{
/* Four non-contesting players hold perimeter spacing rather than crowding the rim. */
var holdX=ti===play.team?rebBasket-reboundDirection*205:rebBasket+reboundDirection*205;
var holdY=role===0?337:(role===1?188:486);
x=mix(x,holdX,box*.42);y=mix(y,holdY,box*.42);
}
}else{
var run=ease((phase-.38)/.62),laneTarget=role===0?0:(role===1?-1:1);
var offensiveBoard=play.team===play.shotTeam;
var outletX=Number.isFinite(Number(play.outletX))?Number(play.outletX):600+reboundDirection*70;
if(ti===play.team&&offensiveBoard){
var isOutlet=play.outletMode==="pass"&&i===play.outletTarget;
var resetX=isOutlet?outletX:(isOffensiveRebounder?outletX-reboundDirection*92:outletX-reboundDirection*165);
var resetY=isOutlet?337:(isOffensiveRebounder?337:(role===1?258:416));
x=mix(x,resetX,run);
y=mix(y,resetY,run);
}else if(isOffensiveRebounder){
var startX=rebBasket-reboundDirection*55;
x=mix(startX,startX+attackDirection*410,run);
y=mix(337,337+laneTarget*0,run);
}else if(isDefensiveRebounder){
var defenderStart=rebBasket-reboundDirection*72;
x=mix(defenderStart,rebBasket+reboundDirection*175,run);
y=mix(337,337+laneTarget*65,run);
}else{
var spreadX=ti===play.team?rebBasket-reboundDirection*205:rebBasket+reboundDirection*230;
x=mix(x,spreadX,run*.55);
y=mix(y,role===1?188:486,run*.55);
}
}
}
}
/* Half-court possessions now visibly enter the front court before the
selected set/play unfolds. This is presentation-only: event timing and
official scoring remain driven by the recorded dice results. */
if(offense&&play&&play.kind==="possession"&&play.scoringType!=="freeThrow"&&!play.fastBreak&&phase<.22){
var entry=ease(phase/.22);
var entryLane=role===0?0:(role===1?-1:1);
var entryX=600-teamDir*(i===handler?88:(i===screener?138:188));
var entryY=337+(role===1?-48:(role===2?48:0));
x=mix(entryX,x,entry);
y=mix(entryY,y,entry);
}
/* Shot-window defensive cushion: once the possession enters its shooting
phase, the primary defender gives the shooter a little visible space.
This is presentation-only and does not alter the dice result, shot timing,
official contest result, or any recorded statistics. The same offset is
mirrored for either basket direction. */
if(!offense&&play&&play.team===attack&&play.kind==="possession"&&
play.scoringType!=="freeThrow"&&i===play.player&&phase>=.58){
var shotWindowShooter=result.find(function(a){
return a.ti===play.team&&a.index===play.player;
});
if(shotWindowShooter){
x=shotWindowShooter.x-baseDir*58;
}
}
/* Three-point release spots must stay inside the painted playing footprint.
Pull corner shooters slightly inward on either basket direction so the
sprite does not appear to stand beyond the sideline or baseline. */
if(offense&&play&&play.kind==="possession"&&play.shot==="three"&&i===play.player&&phase>=.68){
x=Math.max(190,Math.min(1010,x));
y=Math.max(190,Math.min(480,y));
}
/* One authoritative possession path is defined above. Do not layer a second playbook transform over the same player coordinates. */
x=clampX(x);y=clampY(y);
result.push({p:p,team:team.name,x:x,y:y,ti:ti,index:i,offense:offense,dir:teamDir,role:role===0?"handler":(role===1?"wing":"forward")});
});
});
/* v5.8.486 — Help-and-recover spacing.
   When a second defender actually steps up to the ball, the original
   on-ball defender rotates away from the crowd and fills a weak-side lane.
   This is applied after every man/zone play branch so no scheme can leave
   three sprites stacked on the ball-handler. Presentation only. */
if(play&&play.kind==="possession"&&play.scoringType==="fieldGoal"&&phase>.32){
 var offenseActors=result.filter(function(a){return a.ti===play.team;});
 var defenseActors=result.filter(function(a){return a.ti!==play.team;});
 var threatIndex=phase<.62?play.handler:play.player;
 var ballActor=offenseActors.find(function(a){return a.index===threatIndex;})||
   offenseActors.find(function(a){return a.index===play.player;});
 var primary=defenseActors.find(function(a){return a.index===threatIndex;});
 if(ballActor&&primary){
   var helper=null,helperDistance=Infinity;
   defenseActors.forEach(function(d){
     if(d===primary)return;
     var dx=d.x-ballActor.x,dy=d.y-ballActor.y,dist=Math.sqrt(dx*dx+dy*dy);
     if(dist<helperDistance){helperDistance=dist;helper=d;}
   });
   var primaryDx=primary.x-ballActor.x,primaryDy=primary.y-ballActor.y;
   var primaryDistance=Math.sqrt(primaryDx*primaryDx+primaryDy*primaryDy);
   if(helper&&helperDistance<155&&helperDistance<primaryDistance){
     var side=(primary.index%2===0?-1:1);
     var openX=ballActor.x-baseDir*112;
     var openY=ballActor.y+side*112;
     primary.x=mix(primary.x,openX,ease(Math.min(1,(phase-.32)/.22)));
     primary.y=mix(primary.y,openY,ease(Math.min(1,(phase-.32)/.22)));
     var helpGapX=primary.x-helper.x,helpGapY=primary.y-helper.y;
     if(Math.sqrt(helpGapX*helpGapX+helpGapY*helpGapY)<118){
       primary.x=helper.x-baseDir*90;
       primary.y=helper.y+side*85;
     }
     /* Keep the helper as the only defender tight to the ball. */
   }
 }
}
/* v5.8.495 — Kick-outs go to the teammate with the clearest passing window.
   Compare the nearest defender to each eligible perimeter teammate and
   penalize crowded lanes; the handler is never considered as the receiver. */
if(play&&play.kind==="possession"&&play.scoringType==="fieldGoal"&&
   (play.playType==="driveAndKick"||play.playType==="postUpKick")&&
   (play.shot==="three"||play.shot==="jumper")&&phase>=.42&&!play.kickoutTargetSelected){
 var kickCandidates=result.filter(function(a){return a.ti===play.team&&a.index!==play.handler;});
 var kickDefenders=result.filter(function(a){return a.ti!==play.team;});
 var bestKick=null,bestOpenScore=-Infinity;
 kickCandidates.forEach(function(candidate){
   var nearest=Infinity,nearby=0;
   kickDefenders.forEach(function(defender){
     var dx=defender.x-candidate.x,dy=defender.y-candidate.y;
     var distance=Math.sqrt(dx*dx+dy*dy);
     if(distance<nearest)nearest=distance;
     if(distance<170)nearby++;
   });
   var openScore=nearest-nearby*58;
   if(openScore>bestOpenScore){bestOpenScore=openScore;bestKick=candidate;}
 });
 if(bestKick){play.player=bestKick.index;play.kickoutTargetSelected=true;}
}
/* v5.8.489 — Preserve each play's screen/curl/cut until the receiver
   reaches the catch window. Then settle at the shot-type-specific court
   spot: threes outside the arc, jumpers in mid-range, and layups/dunks at
   the rim. The catch-set transition completes before release at .78. */
if(play&&play.kind==="possession"&&play.scoringType==="fieldGoal"&&!play.noShot&&phase>=.64){
 var shooterActor=result.find(function(a){return a.ti===play.team&&a.index===play.player;});
 if(shooterActor){
   var hoopX=baseDir>0?1075:125;
   var releaseWingY=(play.sequence%2===0?430:244);
   var shotReleaseSpot=shotSpotFor(play.shot,play.location,hoopX,baseDir,releaseWingY);
   var setX,setY;
   /* v5.8.492 — Match the catch/release location to the play ending.
      A drive-and-kick is a kick-out jumper unless the recorded shot is a
      three; a pick-and-roll finish belongs at the rim, not at a perimeter
      spot inherited from a mismatched shot-location tag. */
   var playType=play.playType||"";
   var setProgress=ease(Math.min(1,(phase-.64)/.04));
   if(playType==="spotUpShooter"){
     /* The spot-up shooter catches on the left wing and releases from there,
        regardless of the original generic three-point location tag. */
     var spotUpRelease=shotSpotFor("three","leftWing",hoopX,baseDir,releaseWingY);
     setX=spotUpRelease.x;setY=spotUpRelease.y;
   }else if(playType==="stopAndPop"){
     /* Stop-and-Pop releases at the same perimeter/midrange window used by
        the handler's approach, without changing the official shot result. */
     setX=play.shot==="three"?shotReleaseSpot.x:hoopX-baseDir*255;
     setY=play.shot==="three"?shotReleaseSpot.y:(shotReleaseSpot.y===337?releaseWingY:shotReleaseSpot.y);
   }else if(playType==="pickAndRoll"&&(play.shot==="layup"||play.shot==="dunk")){
     setX=hoopX-baseDir*58;setY=337;
   }else if(play.shot==="layup"||play.shot==="dunk"){
     setX=hoopX-baseDir*58;setY=337;
   }else if(play.shot==="jumper"&&(playType==="driveAndKick"||playType==="postUpKick")){
     /* Keep kick-out jumpers at long mid-range, not the shorter default
        jumper marker; the drive-and-kick/post-up choreography uses the same
        release point as the final catch-set animation. */
     setX=hoopX-baseDir*255;setY=shotReleaseSpot.y;
   }else if(play.shot==="three"||play.shot==="jumper"){
     setX=shotReleaseSpot.x;setY=shotReleaseSpot.y;
   }else{
     setX=hoopX-baseDir*220;setY=337;
   }
   shooterActor.x=mix(shooterActor.x,setX,setProgress);
   shooterActor.y=mix(shooterActor.y,setY,setProgress);
 }
}
/* Free-throw alignment: the shooter is centered on the actual free-throw
line and inside the semicircle. Eligible lane players alternate across the
two sides of the painted lane: defenders take the basket-side spaces and
the shooter's teammates take the next spaces. The final defender stays
outside the arc, near the free-throw-line extended (not at mid-court).
All x positions mirror automatically for the opposite basket. */
if(play&&play.kind==="possession"&&play.scoringType==="freeThrow"){
var ftDir=(play.team===0?1:-1)*(play.q<2?1:-1);
var shooterTeamOthers=[0,1,2].filter(function(n){return n!==play.player;});
var outsideSide=((Number(play.sequence)||0)+(Number(play.q)||0)+Number(play.team||0))%2===0?-1:1;
if(ftDir>0){
/* RIGHT-BASKET setup: keep its independently tuned horizontal spacing.
The lower pair is raised slightly while preserving its current spacing. */
var ftHoop=1030;
var ftShooterX=ftHoop-ftDir*155;
var laneNearX=ftHoop-ftDir*64;
var laneFarX=ftHoop-ftDir*144;
var upperLaneY=212,lowerLaneY=372;
var nearLaneSlots=[
{x:laneNearX,y:upperLaneY},
{x:laneNearX,y:lowerLaneY}
];
var farLaneSlots=[
{x:laneFarX,y:lowerLaneY},
{x:laneFarX,y:upperLaneY}
];
var outsideSpot={x:ftShooterX-ftDir*165,y:outsideSide<0?252:422};
result.forEach(function(a){
if(a.ti===play.team&&a.index===play.player){
a.x=ftShooterX-12;a.y=300;
}else if(a.ti===play.team){
var ownSlot=shooterTeamOthers.indexOf(a.index);
if(ownSlot>=0&&ownSlot<2){
a.x=farLaneSlots[ownSlot].x+ftDir*(ownSlot===1?60:72);
a.y=farLaneSlots[ownSlot].y;
}
}else if(a.index<2){
a.x=nearLaneSlots[a.index].x+ftDir*(a.index===0?44:56);
a.y=nearLaneSlots[a.index].y;
}else{
a.x=outsideSpot.x;a.y=outsideSpot.y;
}
});
}else{
/* LEFT-BASKET setup: separately calibrated coordinates, not a blind
reuse of the right-side branch. Keep the same open lane shape and
player spacing, with the shooter inside the left free-throw semicircle. */
var leftHoop=170;
var leftShooterX=leftHoop+155;
var leftNearX=leftHoop+64;
var leftFarX=leftHoop+144;
var leftUpperY=212,leftLowerY=372;
var leftNearSlots=[
{x:leftNearX,y:leftUpperY},
{x:leftNearX,y:leftLowerY}
];
var leftFarSlots=[
{x:leftFarX,y:leftLowerY},
{x:leftFarX,y:leftUpperY}
];
var leftOutside={x:leftShooterX+165,y:outsideSide<0?252:422};
result.forEach(function(a){
if(a.ti===play.team&&a.index===play.player){
a.x=leftShooterX+12;a.y=300;
}else if(a.ti===play.team){
var leftOwnSlot=shooterTeamOthers.indexOf(a.index);
if(leftOwnSlot>=0&&leftOwnSlot<2){
a.x=leftFarSlots[leftOwnSlot].x-(leftOwnSlot===1?60:72);
a.y=leftFarSlots[leftOwnSlot].y;
}
}else if(a.index<2){
a.x=leftNearSlots[a.index].x-(a.index===0?44:56);
a.y=leftNearSlots[a.index].y;
}else{
a.x=leftOutside.x;a.y=leftOutside.y;
}
});
}
}
/* Final whistle reset: once regulation ends, bring all six players back
  toward mid-court instead of leaving them frozen in their last half-court
  offensive/defensive set. Teams remain separated and players keep lanes. */
if(progress>=1){
result.forEach(function(a){
var laneY=[250,337,424];
var teamCenter=a.ti===0?470:730;
var laneOffset=(a.index-1)*92;
a.x=teamCenter;
a.y=laneY[a.index]||337;
a.x+=laneOffset*.12;
});
}
/* v5.8.464 — Keep every animated player safely inside the playing court.
  The painted court is x=105..1095 and y=175..500; this inner margin
  accounts for the visible player sprite width/height so feet and bodies
  do not cross the sidelines or baselines during any play. */
result.forEach(function(a){
 a.x=Math.max(128,Math.min(1072,a.x));
 a.y=Math.max(198,Math.min(477,a.y));
});
return result;
}
global.CalCityPlays={
buildPlays:buildPlays,
formations:formations
};
})(window);
