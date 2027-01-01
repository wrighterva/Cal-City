"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("arena replay uses four equal 3:35 regulation quarters and appends full overtime periods", () => {
  const quarterMs = 3 * 60 * 1000 + 35 * 1000;
  const regulationMs = quarterMs * 4;
  const openingMs = 3600;
  assert.equal(regulationMs, 860000);
  assert.equal(openingMs + regulationMs, 863600);
  assert.match(html, /return 4\+overtimePeriods/);
  assert.match(html, /duration=3600\+totalDuration/);
  assert.match(html, /elapsed\/\(860000\*periodCount\/4\)/);
  assert.match(html, /\(elapsed-3600\)\/totalDuration/);
  assert.match(html, /target\*totalDuration/);
  assert.match(html, /progress\*periodCount/);
  assert.match(html, /q<4\?\("Q"\+\(q\+1\)\)/);
  assert.match(html, /q===4\?"OT"/);
  assert.doesNotMatch(html, /864000/);
  assert.match(html, /quarterSeconds=Math\.max\(0,215\*\(1-quarterProgress\)\)/);
  assert.doesNotMatch(html, /quarterSeconds=Math\.max\(0,180\*\(1-quarterProgress\)\)/);
});
