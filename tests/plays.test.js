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
