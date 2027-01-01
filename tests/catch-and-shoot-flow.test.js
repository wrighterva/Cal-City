"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("index.html","utf8");
const plays=fs.readFileSync("plays.js","utf8");

test("pass receiver plants before the ball arrives",()=>{
 assert.match(plays,/phase>=\.64[\s\S]{0,1800}setProgress=ease\(Math\.min\(1,\(phase-\.64\)\/.04\)\)/);
});
test("receiver catches, secures, and sets before shot release",()=>{
 assert.match(html,/stage>=\.64&&stage<\.70\)actorAction="receive"/);
 assert.match(html,/stage>=\.70&&stage<\.78\)actorAction="setShot"/);
 assert.match(html,/stage>=\.78\)actorAction=play\.noShot\?"pass":play\.shot/);
 assert.match(html,/receivePhase=Math\.max\(0,Math\.min\(1,\(rawPhase-\.64\)\/\.06\)\)/);
});
test("ball pass ends before catch-and-set hold; shot begins at .78",()=>{
 assert.match(html,/phase<\.64&&carrier!==shooterActor/);
 assert.match(html,/phase<\.78\)[\s\S]{0,260}hold it at chest height/);
 assert.match(html,/shotT=Math\.min\(1,\(phase-\.78\)\/\.14\)/);
 assert.match(html,/shotStart=kind==="freeThrow"\?\.50:\.78/);
});
test("same-player possessions do not animate a pass to themselves",()=>{
 assert.match(html,/stage<\.64&&a!==shooter\?"pass":""/);
 assert.match(html,/phase<\.64&&carrier!==shooterActor/);
});
