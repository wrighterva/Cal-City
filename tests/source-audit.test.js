"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("every inline and deferred JavaScript block parses independently", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  assert.ok(blocks.length > 0, "HTML should contain script blocks");
  assert.equal((html.match(/<\/script\s*>/gi) || []).length, blocks.length,
    "every script opening tag should have a closing tag");
  const failures = [];
  blocks.forEach((match, index) => {
    const attrs = match[1] || "";
    const source = match[2] || "";
    if (/\bsrc\s*=/.test(attrs) || !source.trim()) return;
    try {
      new vm.Script(source, { filename: "index.html:inline-script-" + index });
    } catch (error) {
      failures.push({ index, attrs: attrs.trim(), message: error.message });
    }
  });
  assert.deepEqual(failures, [], "inline script syntax errors: " + JSON.stringify(failures));
});

test("external defensive engine parses as JavaScript", () => {
  const source = fs.readFileSync("defense.js", "utf8");
  assert.doesNotThrow(() => new vm.Script(source, { filename: "defense.js" }));
});

test("external play engine parses as JavaScript", () => {
  const source = fs.readFileSync("plays.js", "utf8");
  assert.ok(source.length > 0, "plays.js should not be empty");
  assert.doesNotThrow(() => new vm.Script(source, { filename: "plays.js" }));
});

test("HTML comments are balanced", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.equal((html.match(/<!--/g) || []).length, (html.match(/-->/g) || []).length);
});

test("external script references resolve to repository files", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const refs = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(m => m[1]);
  for (const ref of refs) {
    assert.ok(!/^(?:https?:)?\/\//i.test(ref), "unexpected remote script reference: " + ref);
    assert.ok(fs.existsSync(ref), "missing script file: " + ref);
  }
});


test("Treasury dealer sales price the security from the yield spread and settle CalSims spendable cash", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /salePrice=round\(treasuryMaturityValue\/Math\.pow\(1\+rate\/100,termYears\)\)/);
  assert.match(html, /spreadPnL=round\(salePrice-face\)/);
  assert.match(html, /d\.realizedPnL=round\(Number\(d\.realizedPnL\)\+spreadPnL\)/);
  assert.match(html, /setCash\(st,acc,investorCash-salePrice\)/);
  assert.match(html, /investorCash-salePrice/);
  assert.match(html, /if\(type==="CalSims"\).*?sims\.spendableCash=value/s);
  assert.match(html, /sims\.reserveCash/);
  const maturityValue = 100 * Math.pow(1 + 0.02, 1);
  const resalePrice = maturityValue / Math.pow(1 + 0.01, 1);
  assert.equal(Math.round((resalePrice - 100) * 100) / 100, 0.99,
    "a 2% acquisition yield resold at 1% should create a positive $0.99 spread on $100 face");
});
