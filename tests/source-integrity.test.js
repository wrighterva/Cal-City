"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("all local external script references resolve to repository files", () => {
  const scriptTag = /<script\b([^>]*)>/gi;
  let match;
  const checked = [];
  while ((match = scriptTag.exec(html))) {
    const attrs = match[1];
    const src = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!src) continue;
    const value = src[1];
    if (/^(?:https?:)?\/\//i.test(value) || /^(?:data:|blob:)/i.test(value)) continue;
    const localPath = decodeURIComponent(value.split(/[?#]/)[0]);
    const resolved = path.resolve(__dirname, "..", localPath.replace(/^\//, ""));
    assert.ok(fs.existsSync(resolved), "Missing local script dependency: " + value);
    checked.push(value);
  }
  assert.ok(checked.length > 0, "Expected at least one external script dependency to validate");
});

test("every inline classic JavaScript block parses without syntax errors", () => {
  const scriptTag = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match;
  let count = 0;
  while ((match = scriptTag.exec(html))) {
    const attrs = match[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [,""])[1].toLowerCase();
    if (type && !/(?:javascript|ecmascript)/i.test(type)) continue;
    const source = match[2].replace(/^\s*<!--/, "/*").replace(/-->\s*$/, "*/");
    if (!source.trim()) continue;
    count++;
    assert.doesNotThrow(
      () => new vm.Script(source, { filename: "index.html:inline-script-" + count }),
      "Inline script " + count + " must parse"
    );
  }
  assert.ok(count > 0, "Expected inline JavaScript blocks to validate");
});

test("generated game periods include explicit ball-handling defense opportunities", () => {
  const generatorStart = html.indexOf("function rollPlayer(");
  const generatorEnd = html.indexOf("\nfunction playTeam(", generatorStart);
  assert.ok(generatorStart >= 0 && generatorEnd > generatorStart, "rollPlayer generator must exist");
  const generator = html.slice(generatorStart, generatorEnd);
  assert.ok(generator.includes('defensiveEvents=[{type:"ballHandling"},{type:"ballHandling"}]'));
  assert.ok(generator.includes("defensiveEvents:defensiveEvents"));
});

test("overtime periods preserve generated defensive opportunities", () => {
  assert.ok(html.includes("defensiveEvents:oa.quarters.reduce((all,x)=>all.concat(x.defensiveEvents||[]),[])"));
  assert.ok(html.includes("defensiveEvents:ob.quarters.reduce((all,x)=>all.concat(x.defensiveEvents||[]),[])"));
});

test("standalone game engines parse independently", () => {
  for (const file of ["defense.js", "plays.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.doesNotThrow(() => new vm.Script(source, { filename: file }), file + " must parse");
  }
});

test("player career statistics include steals and blocks in totals, averages, and season history", () => {
  const start = html.indexOf("window.openPlayerCareerStats=function(playerName){");
  const end = html.indexOf("\n};", start);
  assert.ok(start >= 0 && end > start, "player career stats viewer must exist");
  const viewer = html.slice(start, end);
  assert.match(viewer, /row\.steals\+=Number\(p\.steals\)\|\|0/);
  assert.match(viewer, /row\.blocks\+=Number\(p\.blocks\)\|\|0/);
  assert.match(viewer, /fmt\(steals\/gp\)/);
  assert.match(viewer, /fmt\(blocks\/gp\)/);
  assert.match(viewer, /careerSteals/);
  assert.match(viewer, /careerBlocks/);
  assert.match(viewer, /<th>STL<\/th><th>BLK<\/th>/);
});
