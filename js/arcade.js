/*
 * The Arcade side. Loaded the first time someone turns the page.
 * It adds a flower, counters, controls and badges around the same list, and
 * removes them again on the way back to the notebook. The flower is drawn by
 * flower.js.
 */
(function (root) {
  "use strict";

  var App = root.InkApp;
  var Game = root.InkGame;
  var parts = [];       // elements added on enter, removed on leave
  var flaps = {};       // name -> flap counter
  var picked = "";      // id of the task chosen by "Pick one"
  var picking = 0;
  var audio = null;
  var bannerRun = 0;
  var flower = null;

  function make(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }

  function wait(ms) {
    return new Promise(function (done) { setTimeout(done, ms); });
  }

  function plural(n, word) {
    return n + " " + word + (n === 1 ? "" : "s");
  }

  /* ---------- Sound: a short click, only when switched on ---------- */

  function clack(volume) {
    if (!App.state().prefs.sound) return;
    audio = audio || new AudioContext();
    if (audio.state === "suspended") audio.resume();
    var length = Math.floor(audio.sampleRate * 0.018);
    var buffer = audio.createBuffer(1, length, audio.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    var source = audio.createBufferSource();
    var gain = audio.createGain();
    gain.gain.value = volume || 0.12;
    source.buffer = buffer;
    source.connect(gain).connect(audio.destination);
    source.start();
  }

  /* ---------- Split-flap counter ---------- */

  function makeCell(ch) {
    var el = make(
      '<span class="flap"><span class="half top"><b></b></span><span class="half bottom"><b></b></span>' +
      '<span class="half top leaf"><b></b></span><span class="half bottom leaf"><b></b></span></span>'
    );
    var glyphs = el.querySelectorAll("b");
    var leaves = el.querySelectorAll(".leaf");
    var cell = { el: el, now: ch, target: ch, busy: false };

    function rest() {
      glyphs.forEach(function (g) { g.textContent = cell.now; });
    }

    // One flap falls: the old top half drops, then the new bottom half lands.
    function step(next) {
      glyphs[0].textContent = next;
      glyphs[2].textContent = cell.now;
      glyphs[1].textContent = cell.now;
      glyphs[3].textContent = next;
      el.classList.add("moving");
      return leaves[0].animate([{ transform: "rotateX(0)" }, { transform: "rotateX(-90deg)" }], { duration: 45, easing: "ease-in" }).finished
        .then(function () {
          leaves[0].style.visibility = "hidden";
          leaves[1].style.visibility = "visible";
          return leaves[1].animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(0)" }], { duration: 45, easing: "ease-out" }).finished;
        })
        .then(function () {
          leaves[0].style.visibility = "";
          leaves[1].style.visibility = "";
          cell.now = next;
          rest();
          el.classList.remove("moving");
          clack(0.05);
        });
    }

    // Digits only move forwards, like the real thing: 9 is followed by 0.
    function run() {
      if (cell.now === cell.target) { cell.busy = false; return; }
      cell.busy = true;
      step(String((Number(cell.now) + 1) % 10)).then(run);
    }

    cell.set = function (ch, instant) {
      cell.target = ch;
      if (instant || App.calm()) {
        if (!cell.busy) { cell.now = ch; rest(); }
      } else if (!cell.busy) {
        run();
      }
    };
    rest();
    return cell;
  }

  function makeCounter(holder, digits) {
    var cells = [];
    return function (value, instant) {
      var text = String(value).padStart(digits, "0");
      while (cells.length < text.length) {
        var cell = makeCell("0");
        cells.unshift(cell);
        holder.prepend(cell.el);
      }
      text = text.padStart(cells.length, "0");
      cells.forEach(function (c, i) { c.set(text[i], instant); });
      holder.previousElementSibling.textContent = value;
    };
  }

  /* ---------- Building the board ---------- */

  function counterHtml(name, label) {
    return '<div class="stat stat-' + name + '"><span class="label">' + label + '</span>' +
      '<span class="sr"></span><span class="flaps" aria-hidden="true" data-flaps="' + name + '"></span></div>';
  }

  function buildBoard() {
    return make(
      '<section class="board" aria-label="Scoreboard">' +
        '<div class="stats">' + counterHtml("xp", "XP") + counterHtml("level", "Level") +
          counterHtml("streak", "Day streak") + counterHtml("today", "Today, goal " + Game.DAILY_GOAL) + '</div>' +
        '<div class="climb"><div class="bar"><span></span></div><span class="to-next"></span><span class="petals"></span></div>' +
        '<canvas class="flower" aria-hidden="true"></canvas>' +
        '<svg class="leaders" aria-hidden="true"></svg>' +
        '<p class="message"></p>' +
        '<div class="banner" aria-hidden="true"><span></span></div>' +
      '</section>'
    );
  }

  function buildControls() {
    var el = make(
      '<div class="controls" role="group" aria-label="List controls">' +
        '<div class="tabs" role="group" aria-label="Show">' +
          '<button type="button" data-filter="all">All <i></i></button>' +
          '<button type="button" data-filter="open">Open <i></i></button>' +
          '<button type="button" data-filter="done">Done <i></i></button></div>' +
        '<button type="button" class="key pick">Pick one for me</button>' +
        '<label class="sort">Sort <select><option value="added">as added</option><option value="priority">priority first</option><option value="az">A to Z</option></select></label>' +
        '<button type="button" class="key clear">Clear done</button>' +
        '<button type="button" class="key sound"></button>' +
      '</div>'
    );
    el.querySelector(".tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (b) App.setPrefs({ filter: b.dataset.filter });
    });
    el.querySelector("select").addEventListener("change", function () { App.setPrefs({ sort: this.value }); });
    el.querySelector(".pick").addEventListener("click", pickOne);
    el.querySelector(".clear").addEventListener("click", App.clearDone);
    el.querySelector(".sound").addEventListener("click", function () {
      App.setPrefs({ sound: !App.state().prefs.sound });
      clack(0.2);
    });
    return el;
  }

  function buildSide() {
    return make(
      '<aside class="side" aria-label="Badges and history">' +
        '<h2>Last 7 days</h2><ol class="week"></ol>' +
        '<h2>Badges <span class="badge-count"></span></h2><ul class="badges"></ul>' +
      '</aside>'
    );
  }

  /* ---------- Keeping it up to date ---------- */

  function q(sel) {
    return document.querySelector(sel);
  }

  function showNumbers(game, instant) {
    var now = new Date();
    var level = Game.levelInfo(game.xp);
    flaps.xp(game.xp, instant);
    flaps.level(level.level, instant);
    flaps.streak(Game.streak(game, now), instant);
    flaps.today(Game.countOn(game, now), instant);
    q(".stat-today").classList.toggle("met", Game.countOn(game, now) >= Game.DAILY_GOAL);
    q(".climb .bar span").style.width = level.progress * 100 + "%";
    q(".to-next").textContent = level.toNext + " XP to level " + (level.level + 1);
  }

  function showSide(game) {
    var now = new Date();
    var days = Game.lastDays(game, now, 7);
    var most = Math.max.apply(null, days.map(function (d) { return d.count; }).concat(Game.DAILY_GOAL));
    q(".week").replaceChildren.apply(q(".week"), days.map(function (d) {
      var li = make('<li><span class="n"></span><span class="col"></span><span class="d"></span></li>');
      li.querySelector(".n").textContent = d.count || "";
      li.querySelector(".col").style.height = (d.count / most) * 4 + "rem";
      li.querySelector(".d").textContent = d.date.toLocaleDateString("en-GB", { weekday: "short" });
      li.setAttribute("aria-label", d.date.toLocaleDateString("en-GB", { weekday: "long" }) + ", " + plural(d.count, "task"));
      return li;
    }));

    var s = Game.stats(game, now, false);
    q(".badge-count").textContent = Object.keys(game.badges).length + " of " + Game.BADGES.length;
    q(".badges").replaceChildren.apply(q(".badges"), Game.BADGES.map(function (b) {
      var got = !!game.badges[b.id];
      var li = make('<li><strong></strong><span class="hint"></span><span class="tally"></span></li>');
      li.dataset.badge = b.id;
      li.classList.toggle("got", got);
      li.querySelector("strong").textContent = b.name;
      li.querySelector(".hint").textContent = b.hint;
      li.querySelector(".tally").textContent = got ? "Won" : Math.min(b.have(s), b.need) + "/" + b.need;
      return li;
    }));
  }

  function showControls(state) {
    var done = state.tasks.filter(function (t) { return t.done; }).length;
    var counts = { all: state.tasks.length, open: state.tasks.length - done, done: done };
    document.querySelectorAll(".tabs button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.filter === state.prefs.filter));
      b.querySelector("i").textContent = counts[b.dataset.filter];
    });
    q(".sort select").value = state.prefs.sort;
    q(".pick").disabled = counts.open < 2;
    q(".clear").disabled = !done;
    q(".sound").textContent = state.prefs.sound ? "Sound on" : "Sound off";
    q(".sound").setAttribute("aria-pressed", String(state.prefs.sound));
    q(".blank").hidden = !!q("#list .task");
    q(".blank").textContent = state.tasks.length ? "Nothing under this filter." : "No tasks yet. Add one and it shows up as the outline of a petal.";
  }

  // Has to run after the rows are drawn, because lines go from rows to petals.
  function showFlower() {
    if (!flower) return;
    flower.update();
    q(".petals").textContent = flower.petals() + " of " + root.InkFlower.FULL + " petals";
  }

  function message(text) {
    var el = q(".message");
    el.textContent = text;
    if (!App.calm()) el.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0)" }], { duration: 180, easing: "ease-out" });
  }

  // A panel that drops over the board for a new level.
  function banner(text) {
    var run = ++bannerRun;
    var el = q(".banner");
    el.firstChild.textContent = text;
    el.classList.add("on");
    clack(0.25);
    if (!App.calm()) el.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(12deg)", offset: 0.7 }, { transform: "rotateX(0)" }], { duration: 380, easing: "ease-out" });
    wait(1700).then(function () {
      if (run !== bannerRun || !el.isConnected) return;
      if (App.calm()) { el.classList.remove("on"); return; }
      el.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(90deg)" }], { duration: 220, easing: "ease-in" }).finished
        .then(function () { el.classList.remove("on"); });
    });
  }

  function flash(el) {
    if (el && !App.calm()) {
      el.animate([{ transform: "perspective(600px) rotateX(-90deg)" }, { transform: "perspective(600px) rotateX(0)" }], { duration: 240, easing: "ease-out" });
    }
  }

  /* ---------- Rows ---------- */

  function fillRow(li, task) {
    var extra = li.querySelector(".extra");
    if (!extra) {
      extra = make('<span class="extra"><button type="button" class="double">2&times;</button><span class="pts"></span></span>');
      li.querySelector(".text").after(extra);
      extra.querySelector(".double").addEventListener("click", function () {
        App.setPriority(li.dataset.id, this.getAttribute("aria-pressed") !== "true");
      });
    }
    var button = extra.querySelector(".double");
    button.setAttribute("aria-pressed", String(task.priority));
    button.setAttribute("aria-label", "2× points, mark as priority, " + task.text);
    button.title = "Priority, double points";
    button.disabled = task.done;
    extra.querySelector(".pts").textContent = task.done ? "+" + task.paid : Game.points(task);
    if (task.done && picked === task.id) picked = "";
    li.classList.toggle("picked", picked === task.id);
  }

  // Runs down the open tasks and stops on one, for when choosing is the hard part.
  function pickOne() {
    if (App.state().prefs.filter === "done") App.setPrefs({ filter: "open" });
    var open = Array.from(document.querySelectorAll("#list .task:not(.done)"));
    if (open.length < 2) return;
    var run = ++picking;
    var others = open.filter(function (li) { return li.dataset.id !== picked; });
    var winner = others[Math.floor(Math.random() * others.length)];
    picked = "";
    open.forEach(function (li) { li.classList.remove("picked"); });
    var steps = App.calm() ? 0 : Math.max(10, open.length);
    var end = open.indexOf(winner);

    (function tick(i) {
      if (run !== picking || !winner.isConnected) return;
      open.forEach(function (li) { li.classList.remove("scan"); });
      if (i < steps) {
        // Lined up so that the last step before stopping is the row above.
        open[(((end - steps + i) % open.length) + open.length) % open.length].classList.add("scan");
        clack(0.06);
        wait(50 + i * i * 1.6).then(function () { tick(i + 1); });
        return;
      }
      if (winner.classList.contains("done")) return;
      picked = winner.dataset.id;
      winner.classList.add("picked");
      winner.scrollIntoView({ block: "nearest", behavior: App.calm() ? "auto" : "smooth" });
      flash(winner);
      clack(0.25);
      var text = winner.querySelector(".text").textContent;
      message("Next up. " + text);
      App.say("Next up, " + text);
    })(0);
  }

  /* ---------- Called by app.js ---------- */

  function enter() {
    var sheet = document.getElementById("sheet");
    var form = document.getElementById("add");
    var board = buildBoard();
    var controls = buildControls();
    var side = buildSide();
    var blank = make('<p class="blank" hidden></p>');
    form.before(board);
    form.after(controls);
    document.getElementById("list").after(blank);
    sheet.append(side);
    parts = [board, controls, side, blank];
    ["xp", "level", "streak", "today"].forEach(function (name) {
      flaps[name] = makeCounter(board.querySelector('[data-flaps="' + name + '"]'), name === "xp" ? 4 : 2);
    });

    // Start on the totals from last time, so reveal() can count up from them.
    var game = App.state().game;
    showNumbers(Object.assign({}, game, { xp: game.seen.xp }), true);
    showSide(game);
    showControls(App.state());
    flower = root.InkFlower.create(q(".flower"), q(".leaders"));
  }

  // Shows what was earned while the notebook side was open.
  function reveal() {
    if (!q(".board")) return;
    showFlower();
    var state = App.state();
    var fresh = Game.unseen(state.game);
    var newBadges = fresh.badges;
    showNumbers(state.game);
    showControls(state);
    if (fresh.done || newBadges) {
      message("While you were in the notebook you finished " + plural(fresh.done, "task") +
        " for " + fresh.xp + " XP" + (newBadges ? " and won " + plural(newBadges, "badge") : "") + ".");
      App.say(q(".message").textContent);
      var before = Game.levelInfo(state.game.seen.xp).level;
      var after = Game.levelInfo(state.game.xp).level;
      if (after > before) wait(App.calm() ? 0 : 1100).then(function () { if (q(".board")) banner("Level " + after); });
    } else {
      message(state.tasks.some(function (t) { return !t.done; })
        ? "Finish a task and its outline turns into a petal."
        : state.game.done ? "Add a task to grow the next petal." : "Add a task to start the flower.");
    }
    App.setGame(Game.markSeen(state.game));
  }

  function update(change) {
    if (!q(".board")) return;
    var state = App.state();
    showNumbers(state.game);
    showSide(state.game);
    showControls(state);
    showFlower();

    if (change.type === "add") flash(App.row(change.id));
    if (change.type === "finish") {
      clack(0.2);
      var row = App.row(change.id);
      if (row) flash(row.querySelector(".pts"));
      var text = "+" + change.paid + " points.";
      if (change.badges.length) {
        text += " Badge won, " + change.badges.map(function (b) { return b.name; }).join(" and ") + ".";
        change.badges.forEach(function (b) { flash(q('[data-badge="' + b.id + '"]')); });
      } else if (Game.countOn(state.game, new Date()) === Game.DAILY_GOAL) {
        text += " That is today's goal met.";
      }
      message(text);
      App.say(text + (change.level ? " Level " + change.level + "." : ""));
      if (change.level) banner("Level " + change.level);
    }
    if (change.type === "undo") message("Back on the list. " + change.paid + " points returned.");
    if (["finish", "undo"].indexOf(change.type) >= 0) App.setGame(Game.markSeen(state.game));
  }

  function leave() {
    picking++;
    bannerRun++;
    picked = "";
    if (flower) flower.stop();
    flower = null;
    parts.forEach(function (el) { el.remove(); });
    parts = [];
    document.querySelectorAll(".extra").forEach(function (el) { el.remove(); });
    document.querySelectorAll(".picked, .scan").forEach(function (el) { el.classList.remove("picked", "scan"); });
  }

  root.InkArcade = { enter: enter, reveal: reveal, update: update, leave: leave, fillRow: fillRow };
})(globalThis);
