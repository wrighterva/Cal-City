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
