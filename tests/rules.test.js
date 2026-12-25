// Run with: node --test tests/rules.test.js
const test = require("node:test");
const assert = require("node:assert");
require("../js/game.js");
require("../js/store.js");
const { InkGame: G, InkStore: S } = globalThis;

const day = (n) => new Date(2026, 11, n, 10);
const task = (id, extra) => ({ id, text: id, done: false, priority: false, paid: 0, doneOn: "", ...extra });

test("levels start at 0, 50, 150, 300 and 500 XP", () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5].map(G.xpForLevel), [0, 50, 150, 300, 500]);
  assert.strictEqual(G.levelInfo(49).level, 1);
  assert.strictEqual(G.levelInfo(50).level, 2);
  assert.deepStrictEqual(G.levelInfo(100), { level: 2, toNext: 50, progress: 0.5 });
});

test("a task pays 10, a priority task pays 20", () => {
  const list = [task("a"), task("b", { priority: true })];
  assert.strictEqual(G.finish(G.newGame(), list[0], list, day(1)).game.xp, 10);
  assert.strictEqual(G.finish(G.newGame(), list[1], list, day(1)).game.xp, 20);
});

test("ticking and unticking the same task earns nothing", () => {
  const list = [task("a", { priority: true }), task("b")];
  let g = G.newGame();
  let t = list[0];
  for (let i = 0; i < 5; i++) {
    let r = G.finish(g, t, list, day(1));
    r = G.unfinish(r.game, r.task);
    g = r.game;
    t = r.task;
  }
  assert.strictEqual(g.xp, 0);
  assert.strictEqual(g.done, 0);
  assert.strictEqual(g.high, 0);
  assert.deepStrictEqual(g.days, {});
});

test("changing priority after finishing does not change the refund", () => {
  const list = [task("a"), task("b")];
  const r = G.finish(G.newGame(), list[0], list, day(1));
  const back = G.unfinish(r.game, { ...r.task, priority: true });
  assert.strictEqual(back.game.xp, 0);
  assert.strictEqual(back.game.high, 0);
});

test("the streak survives an unfinished today and breaks after a missed day", () => {
  const g = { ...G.newGame(), days: { "2026-12-01": 1, "2026-12-02": 2, "2026-12-03": 1 } };
  assert.strictEqual(G.streak(g, day(3)), 3);
  assert.strictEqual(G.streak(g, day(4)), 3);
  assert.strictEqual(G.streak(g, day(5)), 0);
});

test("the streak carries across a new year", () => {
  const g = { ...G.newGame(), days: { "2026-12-31": 1, "2027-01-01": 1 } };
  assert.strictEqual(G.streak(g, new Date(2027, 0, 1, 0, 5)), 2);
});

test("clean board needs a list of at least 3", () => {
  const two = [task("a", { done: true }), task("b")];
  const three = [task("a", { done: true }), task("b", { done: true }), task("c")];
  assert.ok(!G.finish(G.newGame(), two[1], two, day(1)).game.badges.clean);
  assert.ok(G.finish(G.newGame(), three[2], three, day(1)).game.badges.clean);
});

test("finishing reports a new level and new badges once", () => {
  const list = [task("a"), task("b")];
  const g = { ...G.newGame(), xp: 45, done: 9, badges: { first: "2026-12-01" } };
  const r = G.finish(g, list[0], list, day(2));
  assert.strictEqual(r.level, 2);
  assert.deepStrictEqual(r.badges.map((b) => b.id), ["ten"]);
  assert.deepStrictEqual(G.finish(r.game, list[1], list, day(2)).badges, []);
});

test("unseen counts what was earned since the last look", () => {
  const list = [task("a"), task("b")];
  let g = G.finish(G.newGame(), list[0], list, day(1)).game;
  assert.deepStrictEqual(G.unseen(g), { xp: 10, done: 1, badges: 1 });
  g = G.markSeen(g);
  assert.deepStrictEqual(G.unseen(g), { xp: 0, done: 0, badges: 0 });
});

test("the rules never change the state they are given", () => {
  const list = [task("a"), task("b")];
  const g = Object.freeze({ ...G.newGame(), days: Object.freeze({}), badges: Object.freeze({}) });
  assert.doesNotThrow(() => G.finish(g, Object.freeze(list[0]), list, day(1)));
});

test("unreadable or foreign saves are rejected", () => {
  ["", "{", "null", "[]", '{"v":99,"tasks":[]}', '{"v":1}'].forEach((raw) => {
    assert.strictEqual(S.parse(raw), null, raw);
  });
});

test("bad fields inside a readable save are repaired", () => {
  const s = S.parse(JSON.stringify({
    v: 1,
    tasks: [task("a"), task("a"), { id: "x" }, null, { id: "b", text: "  " }],
    game: { xp: -5, done: "9", days: { nope: 3, "2026-12-01": 2 }, badges: { fake: "x" } },
    prefs: { mode: "purple", sort: "az" }
  }));
  assert.strictEqual(s.tasks.length, 1);
  assert.strictEqual(s.game.xp, 0);
  assert.deepStrictEqual(s.game.days, { "2026-12-01": 2 });
  assert.deepStrictEqual(s.game.badges, {});
  assert.strictEqual(s.prefs.mode, "focus");
  assert.strictEqual(s.prefs.sort, "az");
});
