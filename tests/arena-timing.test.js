"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("arena replay uses four equal 3:35 quarters and synchronized 14:20 timing", () => {
  const quarterMs = 3 * 60 * 1000 + 35 * 1000;
  const gameMs = quarterMs * 4;
  const openingMs = 3600;
  assert.equal(gameMs, 860000);
  assert.equal(openingMs + gameMs, 863600);
  assert.match(html, /duration=863600/);
  assert.match(html, /elapsed\/860000/);
  assert.match(html, /\(elapsed-3600\)\/860000/);
  assert.match(html, /target\*860000/);
  assert.doesNotMatch(html, /864000/);
  assert.match(html, /quarterSeconds=Math\.max\(0,215\*\(1-quarterProgress\)\)/);
  assert.doesNotMatch(html, /quarterSeconds=Math\.max\(0,180\*\(1-quarterProgress\)\)/);
});
