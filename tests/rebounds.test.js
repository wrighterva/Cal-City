"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("function resolveGameRebounds(teamA,teamB){");
const end = html.indexOf("\nfunction shoeCompanyHasActivePlayerDeal", start);
assert.ok(start >= 0 && end > start, "rebound resolver must be present in index.html");
const resolverSource = html.slice(start, end);
const defenseSource = fs.readFileSync("defense.js", "utf8");

function makePlayer(name, events = [], awards = []) {
  return {
    name, rebs: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0,
    quarters: [{ pts: 0, rebs: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, scoringEvents: events }],
    overtime: []
  };
}
function makeTeams(eventsA = [], eventsB = []) {
  const team = (prefix, events) => ({
    team: prefix,
    rebs: 0,
    players: [makePlayer(prefix + "1", events), makePlayer(prefix + "2"), makePlayer(prefix + "3")]
  });
  return [team("A", eventsA), team("B", eventsB)];
}
function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (1664525 * x + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
function runResolver(eventsA, eventsB, awards = [], seed = 12345) {
  const [A, B] = makeTeams(eventsA, eventsB);
  const context = { state: { individualSeasonAwards: awards }, console: { warn() {} }, Math: Object.create(Math) };
  context.Math.random = Array.isArray(seed) ? (() => seed.length ? seed.shift() : 0.5) : seeded(seed);
  vm.runInNewContext(resolverSource + "\nresolveGameRebounds(A,B);", { ...context, A, B });
  return { A, B };
}
function allPlayers(g) { return [...g.A.players, ...g.B.players]; }
function assertReboundTotals(g) {
  const players = allPlayers(g);
  const playerTotal = players.reduce((n, p) => n + p.rebs, 0);
  const periodTotal = players.reduce((n, p) => n + p.quarters[0].rebs, 0);
  assert.equal(playerTotal, periodTotal, "player and period rebounds reconcile");
  assert.equal(playerTotal, g.A.rebs + g.B.rebs, "player and team rebounds reconcile");
  assert.equal(g.A.rebs, g.A.players.reduce((n, p) => n + p.rebs, 0));
  assert.equal(g.B.rebs, g.B.players.reduce((n, p) => n + p.rebs, 0));
}

test("one missed field goal creates exactly one rebound opportunity", () => {
  const g = runResolver([{ type: "fieldGoal", made: false }], [], [], 1);
  assert.equal(allPlayers(g).reduce((n, p) => n + p.rebs, 0), 1);
  assertReboundTotals(g);
});

test("free-throw rules: first miss excluded, final miss and missed And-1 included", () => {
  const events = [
    { type: "freeThrow", made: false, attempt: 1, trip: 2 },
    { type: "freeThrow", made: false, attempt: 2, trip: 2 },
    { type: "freeThrow", made: false, andOne: true }
  ];
  const g = runResolver(events, [], [], 2);
  assert.equal(allPlayers(g).reduce((n, p) => n + p.rebs, 0), 2);
  assertReboundTotals(g);
});

test("offensive rebound adds a real second-chance attempt and a missed second chance can rebound again", () => {
  const g = runResolver([{ type: "fieldGoal", made: false }], [], [], [0.9, 0, 0.9, 0.9, 0.9, 0.9, 0.9, 0, 0.9, 0.9, 0.1]);
  const a = g.A.players[0];
  const synthetic = a.quarters[0].scoringEvents.filter(e => e.syntheticSecondChance);
  assert.ok(synthetic.length >= 1);
  assert.ok(a.fga >= 1);
  assert.equal(a.fgm <= a.fga, true);
  assertReboundTotals(g);
});

test("75/25 team assignment is statistically within tolerance", () => {
  const misses = Array.from({ length: 1200 }, () => ({ type: "fieldGoal", made: false }));
  const g = runResolver(misses, [], [], 987654);
  const records = allPlayers(g).flatMap(p => p.quarters[0].reboundEvents || []);
  const defensive = records.filter(r => r.team === 1).length;
  const ratio = defensive / records.length;
  assert.ok(ratio > 0.70 && ratio < 0.80, "defensive share was " + ratio);
  assertReboundTotals(g);
});

test("Rebounding Title weight bonus improves selection odds for the titled player", () => {
  const events = [{ type: "fieldGoal", made: false }];
  const awards = Array.from({ length: 6 }, () => ({ category: "Rebound Title", player: "B1" }));
  let titled = 0;
  const trials = 500;
  for (let i = 0; i < trials; i++) {
    const g = runResolver(events, [], awards, i + 100);
    if (g.B.players[0].rebs) titled++;
  }
  assert.ok(titled / trials > 0.45, "six-title player should receive a strong share of total boards after the 75/25 team split; observed " + titled / trials);
});

test("overtime missed shots also receive rebound records", () => {
  const [A, B] = makeTeams([], []);
  A.players[0].overtime = [{ pts: 0, rebs: 0, scoringEvents: [{ type: "fieldGoal", made: false }] }];
  B.players.forEach(p => p.overtime = [{ pts: 0, rebs: 0, scoringEvents: [] }]);
  const context = { state: { individualSeasonAwards: [] }, console: { warn() {} }, Math: Object.create(Math) };
  context.Math.random = seeded(321);
  vm.runInNewContext(resolverSource + "\nresolveGameRebounds(A,B);", { ...context, A, B });
  assert.equal(allPlayers({A,B}).reduce((n,p)=>n+((p.overtime[0]||{}).rebs||0),0), 1);
  const total = allPlayers({A,B}).reduce((n,p)=>n+p.rebs,0);
  const otTotal = allPlayers({A,B}).reduce((n,p)=>n+((p.overtime[0]||{}).rebs||0),0);
  assert.equal(total, 1);
  assert.equal(otTotal, 1);
  assert.equal(A.rebs + B.rebs, 1);
});

test("a blocked second-chance basket records a block and creates its rebound",()=>{
 const [A,B]=makeTeams([{type:"fieldGoal",shot:"layup",made:false,points:0,defenderIndex:2}],[]);
 A.players=A.players.slice(0,1);
 B.players=B.players.slice(0,1);
 const values=[0.9,0,0.9,0.9,0.1,0,0.99,0.99,0,0.1,0];
 const context={
  state:{individualSeasonAwards:[]},
  console:{warn(){}},
  Math:Object.create(Math),
  A,B
 };
 context.Math.random=()=>values.length?values.shift():0.5;
 context.window=context;
 vm.runInNewContext(defenseSource,context);
 vm.runInNewContext(resolverSource+"\nresolveGameRebounds(A,B);",context);
 const secondChance=A.players[0].quarters[0].scoringEvents.find(e=>e.syntheticSecondChance);
 assert.ok(secondChance);
 assert.equal(secondChance.defenderIndex,2,"second-chance shot must retain the original on-ball matchup defender");
 assert.equal(secondChance.defenseResolved,true);
 assert.equal(secondChance.blocked,true);
 assert.equal(secondChance.made,false);
 assert.equal(secondChance.points,0);
 assert.equal(B.players[0].blocks,1);
 assert.equal(A.players[0].rebs,1);
 assert.equal(B.players[0].rebs,1);
 assert.equal(A.players[0].pts,0);
 assertReboundTotals({A,B});
});
