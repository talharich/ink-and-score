/*
 * Scoring rules. Runs in both modes.
 *
 * Every function here takes the current state and returns a new one. Nothing
 * touches the page or localStorage, so the rules can be tested on their own.
 */
(function (root) {
  "use strict";

  var POINTS = 10;
  var PRIORITY_POINTS = 20;
  var DAILY_GOAL = 3;
  var DAYS_KEPT = 400;

  // `have` returns how far along the player is, `need` is the target.
  var BADGES = [
    { id: "first", name: "First tick", hint: "Finish 1 task", need: 1, have: function (s) { return s.done; } },
    { id: "ten", name: "Double figures", hint: "Finish 10 tasks", need: 10, have: function (s) { return s.done; } },
    { id: "fifty", name: "Half century", hint: "Finish 50 tasks", need: 50, have: function (s) { return s.done; } },
    { id: "hattrick", name: "Hat-trick", hint: "Finish 3 tasks in one day", need: 3, have: function (s) { return s.today; } },
    { id: "clean", name: "Clean board", hint: "Finish everything on a list of 3 or more", need: 1, have: function (s) { return s.cleared ? 1 : 0; } },
    { id: "heavy", name: "Heavy lifter", hint: "Finish 5 priority tasks", need: 5, have: function (s) { return s.high; } },
    { id: "three", name: "Three on the trot", hint: "Reach a 3 day streak", need: 3, have: function (s) { return s.streak; } },
    { id: "week", name: "Full week", hint: "Reach a 7 day streak", need: 7, have: function (s) { return s.streak; } }
  ];

  function newGame() {
    return { xp: 0, done: 0, high: 0, days: {}, badges: {}, seen: { xp: 0, done: 0, badges: 0 } };
  }

  function dayKey(date) {
    var m = date.getMonth() + 1;
    var d = date.getDate();
    return date.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
  }

  function daysBefore(date, n) {
    // Midday avoids landing on the wrong date when clocks change.
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - n, 12);
  }

  function points(task) {
    return task.priority ? PRIORITY_POINTS : POINTS;
  }

  // Total XP needed to reach a level: 0, 50, 150, 300, 500, ...
  function xpForLevel(level) {
    return 25 * level * (level - 1);
  }

  function levelInfo(xp) {
    var level = 1;
    while (xp >= xpForLevel(level + 1)) level++;
    var from = xpForLevel(level);
    var to = xpForLevel(level + 1);
    return { level: level, toNext: to - xp, progress: (xp - from) / (to - from) };
  }

  function countOn(game, date) {
    return game.days[dayKey(date)] || 0;
  }

  // Days in a row with at least one finished task. Today only adds to the
  // streak, so an unfinished today does not break it until tomorrow.
  function streak(game, now) {
    var n = 0;
    var back = countOn(game, now) > 0 ? 0 : 1;
    while (countOn(game, daysBefore(now, back)) > 0) {
      n++;
      back++;
    }
    return n;
  }

  function lastDays(game, now, count) {
    var out = [];
    for (var i = count - 1; i >= 0; i--) {
      var date = daysBefore(now, i);
      out.push({ date: date, count: countOn(game, date) });
    }
    return out;
  }

  function changeDay(days, key, by) {
    var next = {};
    Object.keys(days).sort().slice(-DAYS_KEPT).forEach(function (k) { next[k] = days[k]; });
    next[key] = Math.max(0, (next[key] || 0) + by);
    if (next[key] === 0) delete next[key];
    return next;
  }

  function copy(obj, changes) {
    return Object.assign({}, obj, changes);
  }

  function stats(game, now, cleared) {
    return {
      done: game.done,
      high: game.high,
      today: countOn(game, now),
      streak: streak(game, now),
      cleared: !!cleared
    };
  }

  // tasks is the whole list, before the change.
  function finish(game, task, tasks, now) {
    var paid = points(task);
    var finished = copy(task, { done: true, paid: paid, doneOn: dayKey(now) });
    var next = copy(game, {
      xp: game.xp + paid,
      done: game.done + 1,
      high: game.high + (task.priority ? 1 : 0),
      days: changeDay(game.days, dayKey(now), 1)
    });

    var othersDone = tasks.every(function (t) { return t.id === task.id || t.done; });
    var s = stats(next, now, othersDone && tasks.length >= 3);
    var earned = BADGES.filter(function (b) { return !game.badges[b.id] && b.have(s) >= b.need; });
    if (earned.length) {
      next.badges = copy(game.badges, {});
      earned.forEach(function (b) { next.badges[b.id] = dayKey(now); });
    }

    var before = levelInfo(game.xp).level;
    var after = levelInfo(next.xp).level;
    return { game: next, task: finished, paid: paid, badges: earned, level: after > before ? after : 0 };
  }

  // Unticking takes back exactly what the task paid, so ticking the same task
  // over and over earns nothing. Badges are kept once earned.
  function unfinish(game, task) {
    var paid = task.paid || 0;
    return {
      game: copy(game, {
        xp: Math.max(0, game.xp - paid),
        done: Math.max(0, game.done - 1),
        high: Math.max(0, game.high - (paid === PRIORITY_POINTS ? 1 : 0)),
        days: task.doneOn ? changeDay(game.days, task.doneOn, -1) : game.days
      }),
      task: copy(task, { done: false, paid: 0, doneOn: "" }),
      paid: paid
    };
  }

  // What was earned since the scoreboard was last looked at.
  function unseen(game) {
    return {
      xp: Math.max(0, game.xp - game.seen.xp),
      done: Math.max(0, game.done - game.seen.done),
      badges: Math.max(0, Object.keys(game.badges).length - game.seen.badges)
    };
  }

  function markSeen(game) {
    return copy(game, { seen: { xp: game.xp, done: game.done, badges: Object.keys(game.badges).length } });
  }

  root.InkGame = {
    BADGES: BADGES,
    DAILY_GOAL: DAILY_GOAL,
    newGame: newGame,
    dayKey: dayKey,
    points: points,
    xpForLevel: xpForLevel,
    levelInfo: levelInfo,
    countOn: countOn,
    streak: streak,
    lastDays: lastDays,
    stats: stats,
    finish: finish,
    unfinish: unfinish,
    unseen: unseen,
    markSeen: markSeen
  };
})(globalThis);
