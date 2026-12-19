/* Cal City play engine
 * Extracted from the arena engine. Keep gameplay logic here so index.html
 * only coordinates the play engine with the arena renderer.
 */
(function(global){
"use strict";
function buildPlays(data){
var plays=[];
for(var q=0;q<4;q++){
var queues=[[],[]],rebounds=[[],[]];
data.teams.forEach(function(team,ti){
(team.players||[]).forEach(function(p,pi){
var quarter=(p.quarters||[])[q]||{},events=Array.isArray(quarter.scoringEvents)?quarter.scoringEvents:[];
events.forEach(function(ev,seq){
queues[ti].push({player:pi,shot:ev.shot||"layup",points:Number(ev.points)||0,made:!!ev.made,
scoringType:ev.type||"fieldGoal",attempt:ev.attempt||null,trip:ev.trip||null,
andOne:!!ev.andOne,andOneId:ev.andOneId||null,
location:ev.location||((ev.shot==="three")?"topKey":"paint"),sequence:seq});
});
var reb=Number(quarter.rebs)||0;for(var r=0;r<reb;r++)rebounds[ti].push(pi);
});
});
var nextTeam=q%2,quarterEvents=[],guard=0;
while((queues[0].length||queues[1].length)&&guard++<600){
if(!queues[nextTeam].length)nextTeam=1-nextTeam;
if(!queues[nextTeam].length)break;
var ti=nextTeam,team=data.teams[ti],basket=queues[ti].shift(),count=Math.max(1,(team.players||[]).length),shooter=basket.player;
var handler=(shooter+1)%count,screener=(shooter+2)%count;
var playTypes=["pickAndRoll","giveAndGo","offBallScreen","hornsMotion","fiveOutMotion","postUpKick","driveAndKick","backdoorCut"];
/* Deterministic rotation: the possession sequence, quarter and team select
   the set. The playbook is not randomly selected. */
var playType=(basket.shot==="layup"&&(basket.sequence+q+ti)%4===0)
?"isoDrive":playTypes[(basket.sequence+q+ti)%playTypes.length];
quarterEvents.push({team:ti,player:shooter,kind:"possession",shot:basket.shot,points:basket.points,
made:basket.made,scoringType:basket.scoringType,attempt:basket.attempt,trip:basket.trip,
andOne:!!basket.andOne,andOneId:basket.andOneId||null,
location:basket.location,handler:(playType==="isoDrive"?shooter:handler),screener:screener,target:shooter,
defender:shooter,matchups:[0,1,2],sequence:basket.sequence,playType:playType,
defenseType:((basket.sequence+q+ti)%3===0?"twoOneZone":"manToMan")});
var nextBasket=queues[ti][0];
if(basket.andOne&&basket.scoringType==="fieldGoal"){nextTeam=ti;}else{nextTeam=(basket.scoringType==="freeThrow"&&nextBasket&&nextBasket.scoringType==="freeThrow"&&nextBasket.trip===basket.trip)?ti:1-ti;}
}
/* Randomize the rebound-credit order while preventing one team from
appearing as the rebound winner more than four times consecutively.
Player credits still come from their original recorded quarter totals. */
var reboundQueues=[rebounds[0].slice(),rebounds[1].slice()];
function shuffleReboundCredits(list){
for(var si=list.length-1;si>0;si--){
var sj=Math.floor(Math.random()*(si+1)),tmp=list[si];list[si]=list[sj];list[sj]=tmp;
}
}
shuffleReboundCredits(reboundQueues[0]);
shuffleReboundCredits(reboundQueues[1]);
/* If the dice totals are too imbalanced to interleave every credit under
the four-in-a-row limit, omit excess visual credits only. Official box-score
totals remain untouched and are still recorded from the dice engine. */
var maxVisible0=4*(reboundQueues[1].length+1);
var maxVisible1=4*(reboundQueues[0].length+1);
if(reboundQueues[0].length>maxVisible0)reboundQueues[0]=reboundQueues[0].slice(0,maxVisible0);
if(reboundQueues[1].length>maxVisible1)reboundQueues[1]=reboundQueues[1].slice(0,maxVisible1);
var reboundPool=[],lastReboundTeam=-1,reboundRun=0;
while(reboundQueues[0].length||reboundQueues[1].length){
var available=[0,1].filter(function(teamIndex){return reboundQueues[teamIndex].length>0;});
var validChoices=available.filter(function(candidate){
var left0=reboundQueues[0].length-(candidate===0?1:0);
var left1=reboundQueues[1].length-(candidate===1?1:0);
return left0<=4*(left1+1)&&left1<=4*(left0+1);
});
var forcedOther=lastReboundTeam!==-1&&reboundRun>=4&&available.indexOf(1-lastReboundTeam)>=0;
var chosenTeam;
if(forcedOther)chosenTeam=1-lastReboundTeam;
else if(validChoices.length===1)chosenTeam=validChoices[0];
else if(validChoices.length>1){
var totalLeft=reboundQueues[0].length+reboundQueues[1].length;
chosenTeam=Math.random()<reboundQueues[0].length/totalLeft?0:1;
if(validChoices.indexOf(chosenTeam)<0)chosenTeam=validChoices[0];
}else chosenTeam=available[0];
var creditPlayer=reboundQueues[chosenTeam].shift();
reboundPool.push({team:chosenTeam,player:creditPlayer});
if(chosenTeam===lastReboundTeam)reboundRun++;else{lastReboundTeam=chosenTeam;reboundRun=1;}
}
/* A missed attempt can produce one rebound event. Never stack extra rebound
animations after the final miss; that was the source of artificial rebound
piles. Official dice-based box-score totals remain unchanged. */
var spacedEvents=[],missedAttempts=[];
quarterEvents.forEach(function(ev){
spacedEvents.push(ev);
var isMiss=!ev.made&&(ev.scoringType!=="freeThrow"||Number(ev.attempt)>=2||!ev.trip);
if(isMiss)missedAttempts.push(ev);
});
var creditIndex=0;
missedAttempts.forEach(function(miss){
var credit=reboundPool[creditIndex++];
if(!credit)return;
var reboundEvent={team:credit.team,player:credit.player,kind:"rebound",points:0,
reboundPlayers:[credit],shotTeam:miss.team,shotSequence:miss.sequence,
shotStyle:miss.shot,shotLocation:miss.location,shotQ:q,
outletTarget:(credit.player+1+(Number(miss.sequence)||0)%2)%Math.max(1,(data.teams[credit.team].players||[]).length),
/* Offensive boards always use a visible outlet pass. Defensive boards
   are secured by the rebounder, who advances the ball up court. */
outletMode:credit.team===miss.team?"pass":"dribble",
reboundDefender:(Number(miss.sequence||0)+q+miss.team)%Math.max(1,(data.teams[1-miss.team].players||[]).length)};
var at=spacedEvents.indexOf(miss);
spacedEvents.splice(at+1,0,reboundEvent);
});
/* A defensive rebound can launch a fast break on the next possession.
Only the team that secured the rebound receives the transition label. */
var pendingFastBreakTeam=null;
spacedEvents.forEach(function(ev,i){
if(ev.kind==="rebound"){
/* Only a defensive rebound starts a transition break. An offensive
   rebound must outlet the ball and flow into a fresh half-court set. */
pendingFastBreakTeam=ev.team!==ev.shotTeam?ev.team:null;
}else if(ev.kind==="possession"){
if(pendingFastBreakTeam===ev.team){
ev.fastBreak=true;
ev.playType="fastBreak";
}
pendingFastBreakTeam=null;
}
ev.q=q;ev.localTime=(i+1)/(spacedEvents.length+1);plays.push(ev);
if(ev.scoringType){
var sourcePlayer=data.teams[ev.team].players[ev.player],sourceQuarter=sourcePlayer.quarters[q];
var matching=(sourceQuarter.scoringEvents||[])[ev.sequence];
if(matching)matching.localTime=ev.localTime;
}
});
}
/* Overtime is still a sudden-death period, but uses the same recorded shot types. */
data.teams.forEach(function(team,ti){
(team.players||[]).forEach(function(p,pi){
(Array.isArray(p.overtime)?p.overtime:[]).forEach(function(ot,oi){
(ot.scoringEvents||[]).forEach(function(ev,ei){
plays.push({q:3,localTime:Math.min(.99,.90+(oi*.03)+(ei*.002)),team:ti,player:pi,kind:"possession",
shot:ev.shot||"layup",points:Number(ev.points)||0,made:!!ev.made,scoringType:ev.type||"fieldGoal",
attempt:ev.attempt||null,trip:ev.trip||null,handler:(pi+1)%3,screener:(pi+2)%3,sequence:ei,
playType:(ev.shot==="layup"&&(ei+oi+ti)%4===0)?"isoDrive":["pickAndRoll","giveAndGo","offBallScreen","hornsMotion","fiveOutMotion","postUpKick","driveAndKick","backdoorCut"][(ei+oi+ti)%8],defender:pi,matchups:[0,1,2],
defenseType:((ei+oi+ti)%3===0?"twoOneZone":"manToMan"),
overtime:true,overtimePeriod:oi+1});
});
});
});
});
return plays;
}
function formations(data,t,progress,play,actionPhase){
var result=[],seconds=t/1000,phase=Math.max(0,Math.min(1,actionPhase||0));
var period=play&&play.q!=null?play.q:Math.min(3,Math.floor(progress*4));
var firstHalf=period<2,attack=play?play.team:Math.floor(t/14000)%2;
var baseDir=(attack===0?1:-1)*(firstHalf?1:-1);
var ease=function(v){v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
var mix=function(a,b,v){return a+(b-a)*ease(v);};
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
/* v5.8.437 — A regular half-court possession has three visible stages:
  advance from the backcourt, establish the half-court set, then execute
  the selected play. Fast breaks keep their existing continuous timing. */
var possessionPhase=playType==="fastBreak"?phase:Math.max(0,Math.min(1,(phase-.22)/.78));
if(play.shot!=="freeThrow"&&playType!=="fastBreak"&&phase<.22){
var bringProgress=ease(phase/.22);
var backcourtX=teamDir>0?180:1020;
var entryX=topX;
if(i===handler){
 x=mix(backcourtX,entryX,bringProgress);y=337;
}else{
 var laneOffset=i===screener?-92:92;
 x=mix(backcourtX-teamDir*24,entryX-teamDir*laneOffset,bringProgress);
 y=mix(337,role===1?244:430,bringProgress);
}
}else if(playType==="fastBreak"){
var breakProgress=ease(phase);
var laneOffset=i===handler?0:(i===screener?-1:1);
var start=teamDir>0?180:1020;
var finish=teamDir>0?965:235;
x=mix(start,finish,breakProgress);
y=mix(337,337+laneOffset*102,breakProgress);
if(i===shooter&&phase>.72){
var gather=ease((phase-.72)/.28);
x=mix(x,rimX-teamDir*55,gather);
y=mix(y,337,gather);
}
}else if(playType==="isoDrive"){
if(i===shooter){
var isoProgress=ease(possessionPhase);
x=mix(topX,rimX-teamDir*72,isoProgress);
y=mix(337,337+(role===1?-20:20),isoProgress);
}else if(i===handler){
x=mix(topX-teamDir*110,topX-teamDir*35,ease(possessionPhase));
y=mix(244,337,ease(possessionPhase));
}else{
x=mix(topX-teamDir*250,topX-teamDir*190,ease(possessionPhase));
y=mix(430,430,ease(possessionPhase));
}
}else if(playType==="pickAndRoll"){
if(i===handler){
x=mix(topX,screenX,ease(Math.min(1,possessionPhase/.58)));
y=mix(337,337,ease(possessionPhase));
}else if(i===screener){
x=mix(screenX-teamDir*100,screenX,ease(Math.min(1,possessionPhase/.38)));
y=mix(244,337,ease(Math.min(1,possessionPhase/.38)));
var roll=ease(Math.max(0,(possessionPhase-.38)/.62));
x=mix(screenX,rollX,roll);y=mix(337,337,roll);
}else{
x=mix(topX-teamDir*160,topX-teamDir*230,ease(possessionPhase));
y=mix(430,nearCornerY,ease(possessionPhase));
}
}else if(playType==="giveAndGo"){
if(i===handler){
x=mix(topX,topX-teamDir*115,ease(Math.min(1,possessionPhase/.35)));
y=mix(337,337,ease(possessionPhase));
}else if(i===shooter){
var cut=ease(Math.max(0,(possessionPhase-.30)/.65));
x=mix(topX-teamDir*100,rimX-teamDir*70,cut);
y=mix(wingY,337,cut);
}else{
x=mix(topX-teamDir*240,topX-teamDir*260,ease(possessionPhase));
y=mix(nearCornerY,nearCornerY,ease(possessionPhase));
}
}else if(playType==="offBallScreen"){
if(i===screener){
var screenSet=ease(Math.min(1,possessionPhase/.38));
x=mix(screenX-teamDir*95,screenX,screenSet);y=mix(244,337,screenSet);
}else if(i===shooter){
var curl=ease(Math.max(0,(possessionPhase-.28)/.72));
x=mix(topX-teamDir*170,screenX-teamDir*15,curl);
y=mix(wingY,337,curl);
}else{
x=mix(topX-teamDir*260,topX-teamDir*275,ease(possessionPhase));
y=mix(nearCornerY,nearCornerY,ease(possessionPhase));
}
}else if(playType==="hornsMotion"){
if(i===handler){
x=mix(topX,topX-teamDir*45,ease(possessionPhase));y=337;
}else if(i===screener){
var hornsSet=ease(Math.min(1,possessionPhase/.30));
x=mix(screenX-teamDir*30,screenX,hornsSet);y=mix(244,337,hornsSet);
var hornsRoll=ease(Math.max(0,(possessionPhase-.30)/.70));
x=mix(x,rollX,hornsRoll);y=mix(337,337,hornsRoll);
}else{
var hornsCut=ease(Math.max(0,(possessionPhase-.35)/.65));
x=mix(topX-teamDir*235,topX-teamDir*120,hornsCut);
y=mix(430,nearCornerY,hornsCut);
}
}else if(playType==="fiveOutMotion"){
var orbit=ease(possessionPhase);
if(i===handler){x=mix(topX,topX-teamDir*65,orbit);y=mix(337,337,orbit);}
else if(i===screener){x=mix(screenX-teamDir*120,topX-teamDir*205,orbit);y=mix(244,nearCornerY,orbit);}
else{x=mix(topX-teamDir*250,topX-teamDir*280,orbit);y=mix(430,farCornerY,orbit);}
}else if(playType==="postUpKick"){
if(i===shooter){
var postSeal=ease(Math.min(1,possessionPhase/.42));
x=mix(rimX-teamDir*190,rimX-teamDir*68,postSeal);
y=mix(337,337,postSeal);
}else if(i===handler){
var postEntry=ease(Math.min(1,possessionPhase/.48));
x=mix(topX,topX-teamDir*125,postEntry);
y=mix(337,337,postEntry);
}else{
var kickSpace=ease(Math.max(0,(possessionPhase-.42)/.58));
x=mix(topX-teamDir*230,topX-teamDir*310,kickSpace);
y=mix(nearCornerY,farCornerY,kickSpace);
}
}else if(playType==="driveAndKick"){
if(i===handler){
var drive=ease(Math.min(1,possessionPhase/.58));
x=mix(topX,screenX-teamDir*25,drive);
y=mix(337,337,drive);
}else if(i===shooter){
var kick=ease(Math.max(0,(possessionPhase-.48)/.52));
x=mix(topX-teamDir*150,topX-teamDir*280,kick);
y=mix(wingY,farCornerY,kick);
}else{
var lift=ease(Math.max(0,(possessionPhase-.50)/.50));
x=mix(topX-teamDir*290,topX-teamDir*210,lift);
y=mix(nearCornerY,nearCornerY,lift);
}
}else if(playType==="backdoorCut"){
if(i===shooter){
var backdoor=ease(Math.max(0,(possessionPhase-.28)/.72));
x=mix(topX-teamDir*175,rimX-teamDir*75,backdoor);
y=mix(wingY,337,backdoor);
}else if(i===handler){
var read=ease(Math.min(1,possessionPhase/.45));
x=mix(topX,topX-teamDir*85,read);y=337;
}else{
var weakSide=ease(Math.max(0,(possessionPhase-.35)/.65));
x=mix(topX-teamDir*275,topX-teamDir*310,weakSide);
y=mix(nearCornerY,farCornerY,weakSide);
}
}
}else{
x=mix(x,homeX+teamDir*150,Math.min(1,phase*.5));y=baseY+drift;
}
}else{
/* Defense begins in a compact 2–1 shell: two perimeter defenders and
   one paint protector. The middle defender reacts to penetration while
   perimeter defenders close out toward the nearest shooters after a pass. */
var basketX=teamDir>0?170:1030;
var guardX=basketX-teamDir*430,wingX=basketX-teamDir*315,paintX=basketX-teamDir*205;
var shellY=i===0?244:(i===1?430:337);
x=i===2?paintX:guardX+(i===0?-18:18);
y=shellY;
if(play&&play.team===attack&&play.kind==="possession"&&play.scoringType!=="freeThrow"){
var targetX=play.location==="leftCorner"?(teamDir>0?940:260):play.location==="rightCorner"?(teamDir>0?940:260):play.location==="leftWing"?(teamDir>0?825:375):play.location==="rightWing"?(teamDir>0?825:375):play.location==="topKey"?600:play.location==="leftElbow"?(teamDir>0?845:355):play.location==="rightElbow"?(teamDir>0?845:355):play.location==="leftMid"?(teamDir>0?845:355):play.location==="rightMid"?(teamDir>0?845:355):(teamDir>0?970:230);
var targetY=play.location==="leftCorner"?505:play.location==="rightCorner"?169:play.location==="leftWing"?455:play.location==="rightWing"?219:play.location==="leftElbow"?400:play.location==="rightElbow"?274:play.location==="leftMid"?420:play.location==="rightMid"?254:337;
var matchX=targetX,matchY=targetY;
var assignedIndex=i;
var handlerDef=assignedIndex===play.defender;
var shooterDef=assignedIndex===play.player;
var assignedX=targetX+(assignedIndex===0?-42:assignedIndex===1?42:0);
var assignedY=assignedIndex===0?244:assignedIndex===1?430:337;
var rimX=teamDir>0?1075:125;
if(play.defenseType==="twoOneZone"){
/* Two perimeter players remain wide; the middle defender protects the
   lane and steps up when the ball handler drives. */
if(i===2){
var middleHomeX=paintX;
var middleY=337;
if(play.playType==="isoDrive"||play.playType==="fastBreak"||play.shot==="layup"){
var driveReact=ease(Math.min(1,Math.max(0,(phase-.12)/.48)));
x=mix(middleHomeX,rimX-teamDir*72,driveReact);
y=mix(middleY,337,driveReact);
}else{
var middleSet=ease(Math.min(1,phase/.25));
x=mix(middleHomeX,paintX+teamDir*28,middleSet);
y=mix(middleY,337,middleSet);
}
}else{
var perimeterSlot=i===0?0:1;
var perimeterY=perimeterSlot===0?244:430;
var passReact=ease(Math.max(0,(phase-.38)/.50));
var closestSide=(play.location==="leftCorner"||play.location==="leftWing"||play.location==="leftElbow"||play.location==="leftMid")?0:
(play.location==="rightCorner"||play.location==="rightWing"||play.location==="rightElbow"||play.location==="rightMid")?1:
(play.location==="topKey"?perimeterSlot:(play.player%2));
var contestTargetX=closestSide===perimeterSlot?targetX:guardX+(perimeterSlot===0?-18:18);
var contestTargetY=closestSide===perimeterSlot?targetY:perimeterY;
x=mix(guardX+(perimeterSlot===0?-18:18),contestTargetX,passReact);
y=mix(perimeterY,contestTargetY,passReact);
}
}else{
/* Man-to-man fallback retains the assigned matchup and on-ball help. */
var defenderX=guardX+(i-1)*55;
var defenderY=laneY[i];
var matchupX=targetX+(i-1)*58;
var matchupY=targetY+(i-1)*28;
if(play.playType==="isoDrive"){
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
}else if(play.playType==="pickAndRoll"){
if(handlerDef&&phase<.68){var hedge=ease(phase/.68);x=mix(defenderX,defenderX+teamDir*35,hedge);y=mix(defenderY,337,hedge);}
else if(phase>=.42&&shooterDef){var tagRoll=ease((phase-.42)/.58);x=mix(defenderX,defenderX-teamDir*52,tagRoll);y=mix(defenderY,337,tagRoll);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.30)));y=mix(y,defenderY,ease(Math.min(1,phase/.30)));}
}else if(play.playType==="giveAndGo"){
if(handlerDef&&phase<.70){var deny=ease(phase/.70);x=mix(defenderX,defenderX+teamDir*28,deny);y=mix(defenderY,337,deny);}
else if(shooterDef&&phase>=.28){var chase=ease((phase-.28)/.72);x=mix(defenderX,defenderX-teamDir*42,chase);y=mix(defenderY,337,chase);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="offBallScreen"){
if(shooterDef&&phase>=.28){var trail=ease((phase-.28)/.72);x=mix(defenderX,defenderX-teamDir*55,trail);y=mix(defenderY,defenderY+18,trail);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.34)));y=mix(y,defenderY,ease(Math.min(1,phase/.34)));}
}else if(play.playType==="hornsMotion"){
if(handlerDef&&phase<.72){var hedgeHorns=ease(phase/.72);x=mix(defenderX,defenderX+teamDir*34,hedgeHorns);y=mix(defenderY,337,hedgeHorns);}
else if(shooterDef&&phase>=.35){var hornsTag=ease((phase-.35)/.65);x=mix(defenderX,defenderX-teamDir*48,hornsTag);y=mix(defenderY,337,hornsTag);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="fiveOutMotion"){
if(handlerDef&&phase<.72){var fiveHedge=ease(phase/.72);x=mix(defenderX,defenderX+teamDir*30,fiveHedge);y=mix(defenderY,337,fiveHedge);}
else if(shooterDef&&phase>=.32){var fiveChase=ease((phase-.32)/.68);x=mix(defenderX,defenderX-teamDir*45,fiveChase);y=mix(defenderY,defenderY+20,fiveChase);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="postUpKick"){
if(shooterDef&&phase<.72){var postDef=ease(phase/.72);x=mix(defenderX,defenderX-teamDir*52,postDef);y=mix(defenderY,337,postDef);}
else if(phase>=.42&&handlerDef){var postHelp=ease((phase-.42)/.58);x=mix(defenderX,defenderX+teamDir*52,postHelp*.55);y=mix(defenderY,defenderY+(defenderY<337?18:-18),postHelp*.55);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.30)));y=mix(y,defenderY,ease(Math.min(1,phase/.30)));}
}else if(play.playType==="driveAndKick"){
if(handlerDef&&phase<.68){var driveContain=ease(phase/.68);x=mix(defenderX,defenderX+teamDir*24,driveContain);y=mix(defenderY,337,driveContain);}
else if(phase>=.48&&shooterDef){var kickClose=ease((phase-.48)/.42);x=mix(defenderX,defenderX-teamDir*28,kickClose);y=mix(defenderY,defenderY,kickClose);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.35)));y=mix(y,defenderY,ease(Math.min(1,phase/.35)));}
}else if(play.playType==="backdoorCut"){
if(shooterDef&&phase>=.30){var cutChase=ease(Math.min(1,(phase-.30)/.58));x=mix(defenderX,defenderX-teamDir*18,cutChase);y=mix(defenderY,defenderY,cutChase);}
else if(handlerDef){var denyPass=ease(Math.min(1,phase/.68));x=mix(defenderX,defenderX-teamDir*30,denyPass);y=mix(defenderY,337,denyPass);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.35)));y=mix(y,defenderY,ease(Math.min(1,phase/.35)));}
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
}else if(play.playType==="pickAndRoll"){
if(handlerDef&&phase<.68){var hedge=ease(phase/.68);x=mix(defenderX,defenderX+teamDir*35,hedge);y=mix(defenderY,337,hedge);}
else if(phase>=.42&&shooterDef){var tagRoll=ease((phase-.42)/.58);x=mix(defenderX,defenderX-teamDir*52,tagRoll);y=mix(defenderY,337,tagRoll);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.30)));y=mix(y,defenderY,ease(Math.min(1,phase/.30)));}
}else if(play.playType==="giveAndGo"){
if(handlerDef&&phase<.70){var deny=ease(phase/.70);x=mix(defenderX,defenderX+teamDir*28,deny);y=mix(defenderY,337,deny);}
else if(shooterDef&&phase>=.28){var chase=ease((phase-.28)/.72);x=mix(defenderX,defenderX-teamDir*42,chase);y=mix(defenderY,337,chase);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="offBallScreen"){
if(shooterDef&&phase>=.28){var trail=ease((phase-.28)/.72);x=mix(defenderX,defenderX-teamDir*55,trail);y=mix(defenderY,defenderY+18,trail);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.34)));y=mix(y,defenderY,ease(Math.min(1,phase/.34)));}
}else if(play.playType==="hornsMotion"){
if(handlerDef&&phase<.72){var hedgeHorns=ease(phase/.72);x=mix(defenderX,defenderX+teamDir*34,hedgeHorns);y=mix(defenderY,337,hedgeHorns);}
else if(shooterDef&&phase>=.35){var hornsTag=ease((phase-.35)/.65);x=mix(defenderX,defenderX-teamDir*48,hornsTag);y=mix(defenderY,337,hornsTag);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="fiveOutMotion"){
if(handlerDef&&phase<.72){var fiveHedge=ease(phase/.72);x=mix(defenderX,defenderX+teamDir*30,fiveHedge);y=mix(defenderY,337,fiveHedge);}
else if(shooterDef&&phase>=.32){var fiveChase=ease((phase-.32)/.68);x=mix(defenderX,defenderX-teamDir*45,fiveChase);y=mix(defenderY,defenderY+20,fiveChase);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.32)));y=mix(y,defenderY,ease(Math.min(1,phase/.32)));}
}else if(play.playType==="postUpKick"){
if(shooterDef&&phase<.72){var postDef=ease(phase/.72);x=mix(defenderX,defenderX-teamDir*52,postDef);y=mix(defenderY,337,postDef);}
else if(phase>=.42&&handlerDef){var postHelp=ease((phase-.42)/.58);x=mix(defenderX,defenderX+teamDir*52,postHelp*.55);y=mix(defenderY,defenderY+(defenderY<337?18:-18),postHelp*.55);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.30)));y=mix(y,defenderY,ease(Math.min(1,phase/.30)));}
}else if(play.playType==="driveAndKick"){
if(handlerDef&&phase<.68){var driveContain=ease(phase/.68);x=mix(defenderX,defenderX+teamDir*24,driveContain);y=mix(defenderY,337,driveContain);}
else if(phase>=.48&&shooterDef){var kickClose=ease((phase-.48)/.42);x=mix(defenderX,defenderX-teamDir*28,kickClose);y=mix(defenderY,defenderY+18,kickClose);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.35)));y=mix(y,defenderY,ease(Math.min(1,phase/.35)));}
}else if(play.playType==="backdoorCut"){
if(shooterDef&&phase>=.30){var cutChase=ease(Math.min(1,(phase-.30)/.58));x=mix(defenderX,defenderX-teamDir*18,cutChase);y=mix(defenderY,defenderY,cutChase);}
else if(handlerDef){var denyPass=ease(Math.min(1,phase/.68));x=mix(defenderX,defenderX-teamDir*30,denyPass);y=mix(defenderY,337,denyPass);}
else{x=mix(x,defenderX,ease(Math.min(1,phase/.35)));y=mix(y,defenderY,ease(Math.min(1,phase/.35)));}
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
