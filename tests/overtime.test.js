"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");

function loadTiePredicate() {
  const match = html.match(/function isGameTied\(scoreA,scoreB\)\{return Number\(scoreA\)===Number\(scoreB\);\}/);
  assert.ok(match, "the shared regulation tie predicate must exist");
  return vm.runInNewContext("(" + match[0] + "; isGameTied)");
}

test("overtime is not triggered when regulation ends with a winner", () => {
  const isGameTied = loadTiePredicate();
  assert.equal(isGameTied(87, 86), false);
  assert.equal(isGameTied(86, 87), false);
  assert.equal(isGameTied(100, 92), false);
});

test("overtime is triggered for every tied regulation score, including 0-0", () => {
  const isGameTied = loadTiePredicate();
  assert.equal(isGameTied(87, 87), true);
  assert.equal(isGameTied(0, 0), true);
});

test("playGame gates each overtime period on the current tied score", () => {
  assert.match(html, /function playGame\(a,b\)\{\s*let A=playTeam\(a\),B=playTeam\(b\),ot=0;while\(isGameTied\(A\.score,B\.score\)\)\{/);
  assert.match(html, /A\.score=A\.players\.reduce\(\(x,p\)=>x\+p\.pts,0\);B\.score=B\.players\.reduce\(\(x,p\)=>x\+p\.pts,0\);A\.rebs=/);
  assert.match(html, /return\{\s*A,B,winner,loser,ot,/);
});
