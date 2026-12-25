/*
 * Reads and writes everything the app remembers, under one localStorage key.
 * Saved data is checked field by field, because it can be edited by hand,
 * cut short, or written by a different version.
 */
(function (root) {
  "use strict";

  var KEY = "ink-and-score";
  var BROKEN_KEY = "ink-and-score.broken";
  var VERSION = 1;
  var Game = root.InkGame;

  function empty() {
    return {
      v: VERSION,
      tasks: [],
      game: Game.newGame(),
      prefs: { mode: "focus", filter: "all", sort: "added", sound: false }
    };
  }

  function isObject(x) {
    return !!x && typeof x === "object" && !Array.isArray(x);
  }

  function count(x) {
    return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
  }

  function oneOf(x, options) {
    return options.indexOf(x) >= 0 ? x : options[0];
  }

  function cleanTasks(list) {
    var used = {};
    return list.filter(function (t) {
      if (!isObject(t) || typeof t.text !== "string" || !t.text.trim()) return false;
      if (typeof t.id !== "string" || !t.id || used[t.id]) return false;
      used[t.id] = true;
      return true;
    }).map(function (t) {
      return {
        id: t.id,
        text: t.text,
        done: t.done === true,
        priority: t.priority === true,
        paid: t.done === true ? count(t.paid) : 0,
        doneOn: t.done === true && typeof t.doneOn === "string" ? t.doneOn : ""
      };
    });
  }

  function cleanGame(g) {
    var out = Game.newGame();
    if (!isObject(g)) return out;
    out.xp = count(g.xp);
    out.done = count(g.done);
    out.high = count(g.high);
    if (isObject(g.days)) {
      Object.keys(g.days).forEach(function (k) {
        if (/^\d{4}-\d\d-\d\d$/.test(k) && count(g.days[k])) out.days[k] = count(g.days[k]);
      });
    }
    if (isObject(g.badges)) {
      Game.BADGES.forEach(function (b) {
        if (typeof g.badges[b.id] === "string") out.badges[b.id] = g.badges[b.id];
      });
    }
    if (isObject(g.seen)) {
      out.seen = { xp: count(g.seen.xp), done: count(g.seen.done), badges: count(g.seen.badges) };
    }
    return out;
  }

  // Returns null when the text is not something this version can read.
  function parse(raw) {
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return null;
    }
    if (!isObject(data) || data.v !== VERSION || !Array.isArray(data.tasks)) return null;
    var p = isObject(data.prefs) ? data.prefs : {};
    return {
      v: VERSION,
      tasks: cleanTasks(data.tasks),
      game: cleanGame(data.game),
      prefs: {
        mode: oneOf(p.mode, ["focus", "arcade"]),
        filter: oneOf(p.filter, ["all", "open", "done"]),
        sort: oneOf(p.sort, ["added", "priority", "az"]),
        sound: p.sound === true
      }
    };
  }

  function load() {
    var raw = null;
    try {
      raw = root.localStorage.getItem(KEY);
    } catch (e) {
      return { state: empty(), problem: "blocked" };
    }
    if (raw === null) return { state: empty(), problem: "" };
    var state = parse(raw);
    if (state) return { state: state, problem: "" };
    // Keep the unreadable copy instead of overwriting it.
    try { root.localStorage.setItem(BROKEN_KEY, raw); } catch (e) { /* storage full */ }
    return { state: empty(), problem: "broken" };
  }

  function save(state) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  root.InkStore = { KEY: KEY, BROKEN_KEY: BROKEN_KEY, empty: empty, parse: parse, load: load, save: save };
})(globalThis);
