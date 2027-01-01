"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("overtime second-chance animation uses the recorded matchup defender", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const player = (events = [], reboundEvents = []) => ({
    quarters: [],
    overtime: [{ scoringEvents: events, reboundEvents }]
  });
  const teamA = {
    players: [
      player([{ type: "fieldGoal", shot: "layup", made: false, points: 0 }]),
      player(),
      player()
    ]
  };
  const teamB = {
    players: [
      player(),
      player(),
      player([], [{
        team: 1,
        player: 2,
        shotTeam: 0,
        shotPlayer: 0,
        shotSequence: 0,
        secondChance: {
          team: 1,
          player: 2,
          sequence: 1,
          shot: "layup",
          points: 2,
          made: true,
          defenderIndex: 2
        }
      }])
    ]
  };
  const plays = context.window.CalCityPlays.buildPlays({ teams: [teamA, teamB] });
  const secondChance = plays.find(event => event.secondChance === true);
  assert.ok(secondChance, "expected an overtime second-chance play");
  assert.equal(secondChance.defender, 2);
});

test("ball-handling steals and turnovers enter the play timeline with defender attribution", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const makePlayer = (scoringEvents = [], defensiveEvents = []) => ({
    quarters: [{ scoringEvents, defensiveEvents, reboundEvents: [] }],
    overtime: []
  });
  const teams = [
    { players: [makePlayer([], [{ type: "ballHandling", stolen: true, stolenBy: "B3", stolenByIndex: 2 }]), makePlayer(), makePlayer()] },
    { players: [makePlayer([{ type: "fieldGoal", shot: "layup", made: true, points: 2 }]), makePlayer(), makePlayer()] }
  ];
  const events = context.window.CalCityPlays.buildPlays({ teams });
  const turnover = events.find(event => event.kind === "turnover");
  assert.ok(turnover, "expected a ball-handling turnover in the play timeline");
  assert.equal(turnover.team, 0);
  assert.equal(turnover.stolen, true);
  assert.equal(turnover.stolenBy, "B3");
  assert.equal(turnover.stolenByIndex, 2);
  assert.equal(turnover.scoringType, "ballHandling");
});


test("stolen scoring events are normalized to turnovers in regulation and overtime",()=>{
 const context={window:{}};vm.runInNewContext(fs.readFileSync("plays.js","utf8"),context);
 const stolen={type:"fieldGoal",shot:"layup",made:false,points:0,cancelled:true,stolen:true,stolenBy:"B3",stolenByIndex:2};
 const makePlayer=(events=[],overtime=[])=>({quarters:[{scoringEvents:events,reboundEvents:[]}],overtime});
 const teams=[{players:[makePlayer([stolen]),makePlayer(),makePlayer()]},{players:[makePlayer(),makePlayer(),makePlayer()]}];
 const events=context.window.CalCityPlays.buildPlays({teams});
 const turnover=events.find(e=>e.team===0&&e.player===0&&e.kind==="turnover");
 assert.ok(turnover);
 assert.equal(turnover.stolen,true);
 assert.equal(turnover.stolenByIndex,2);
 const otTeams=[{players:[{quarters:[],overtime:[{scoringEvents:[stolen],reboundEvents:[]}]},makePlayer(),makePlayer()]},{players:[makePlayer(),makePlayer(),makePlayer()]}];
 const otEvents=context.window.CalCityPlays.buildPlays({teams:otTeams});
 const otTurnover=otEvents.find(e=>e.team===0&&e.player===0&&e.kind==="turnover"&&e.overtime===true);
 assert.ok(otTurnover);
 assert.equal(otTurnover.stolen,true);
 assert.equal(otTurnover.stolenByIndex,2);
});
test("overtime ball-handling turnovers enter the play timeline with defender attribution", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const makePlayer = (scoringEvents = [], defensiveEvents = []) => ({
    quarters: [],
    overtime: [{ scoringEvents, defensiveEvents, reboundEvents: [] }]
  });
  const teams = [
    { players: [makePlayer([], [{ type: "ballHandling", stolen: true, stolenBy: "B2", stolenByIndex: 1 }]), makePlayer(), makePlayer()] },
    { players: [makePlayer(), makePlayer(), makePlayer()] }
  ];
  const events = context.window.CalCityPlays.buildPlays({ teams });
  const turnover = events.find(event => event.kind === "turnover" && event.overtime === true);
  assert.ok(turnover, "expected an overtime ball-handling turnover in the play timeline");
  assert.equal(turnover.team, 0);
  assert.equal(turnover.stolen, true);
  assert.equal(turnover.stolenBy, "B2");
  assert.equal(turnover.stolenByIndex, 1);
  assert.equal(turnover.overtimePeriod, 1);
});

test("blocked-shot animation preserves the actual helper defender, not only the assigned matchup", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const player = (events = []) => ({
    quarters: [{ scoringEvents: events, reboundEvents: [] }],
    overtime: []
  });
  const blockedShot = {
    type: "fieldGoal", shot: "layup", made: false, points: 0,
    blocked: true, blockedBy: "B3", blockedByIndex: 2, defenderIndex: 0
  };
  const teams = [
    { players: [player([blockedShot]), player(), player()] },
    { players: [player(), player(), player()] }
  ];
  const plays = context.window.CalCityPlays.buildPlays({ teams });
  const block = plays.find(event => event.team === 0 && event.kind === "possession" && event.blocked);
  assert.ok(block, "expected the blocked shot in the arena timeline");
  assert.equal(block.defender, 0, "assigned matchup must remain available");
  assert.equal(block.blockedByIndex, 2, "actual helper blocker must reach the renderer");
  assert.equal(block.blockedBy, "B3");
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /Number\.isInteger\(play\.blockedByIndex\)\?play\.blockedByIndex/);
});


test("standard two-shot free throws play consecutively before the next possession", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const player = scoringEvents => ({ quarters: [{ scoringEvents, reboundEvents: [] }], overtime: [] });
  const teams = [
    { players: [
      player([
        { type: "freeThrow", shot: "freeThrow", made: true, points: 1, attempt: 1, trip: 1 },
        { type: "freeThrow", shot: "freeThrow", made: false, points: 0, attempt: 2, trip: 1 }
      ]),
      player([{ type: "fieldGoal", shot: "layup", made: true, points: 2 }]),
      player([])
    ] },
    { players: [player([]), player([]), player([])] }
  ];
  const events = context.window.CalCityPlays.buildPlays({ teams });
  const first = events.findIndex(event => event.team === 0 && event.scoringType === "freeThrow" && event.attempt === 1);
  assert.ok(first >= 0, "first free throw should appear");
  assert.equal(events[first + 1].team, 0);
  assert.equal(events[first + 1].scoringType, "freeThrow");
  assert.equal(events[first + 1].attempt, 2);
  assert.equal(events[first + 1].trip, 1);
  assert.notEqual(events[first + 1].kind, "inbound");
});

test("and-one free throws remain a single bonus attempt", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync("plays.js", "utf8"), context);
  const player = scoringEvents => ({ quarters: [{ scoringEvents, reboundEvents: [] }], overtime: [] });
  const teams = [
    { players: [player([
      { type: "fieldGoal", shot: "layup", made: true, points: 2, andOne: true, andOneId: "and1-test" },
      { type: "freeThrow", shot: "freeThrow", made: true, points: 1, attempt: 1, trip: "and1-test", andOne: true, andOneId: "and1-test" }
    ]), player([]), player([])] },
    { players: [player([]), player([]), player([])] }
  ];
  const events = context.window.CalCityPlays.buildPlays({ teams });
  const bonus = events.filter(event => event.team === 0 && event.scoringType === "freeThrow");
  assert.equal(bonus.length, 1);
  assert.equal(bonus[0].andOne, true);
});
