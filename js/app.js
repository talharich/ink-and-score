/*
 * The task list itself: state, rendering, and switching sides.
 * Arcade mode adds to this through InkApp and never keeps its own task data.
 */
(function (root) {
  "use strict";

  var Game = root.InkGame;
  var Store = root.InkStore;
  var doc = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };

  var loaded = Store.load();
  var state = loaded.state;
  var arcade = null;        // set once arcade.js has loaded
  var turning = null;       // the running page turn, if any
  var removed = null;       // what Undo would bring back
  var toastTimer = 0;
  var rows = new Map();     // task id -> its <li>

  /* ---------- State changes ---------- */

  // Every change goes through here. `change` tells Arcade what to animate.
  function commit(changes, change) {
    state = Object.assign({}, state, changes);
    if (!Store.save(state)) toast("Not saved. Browser storage is full or blocked.");
    render();
    if (arcade && state.prefs.mode === "arcade") arcade.update(change || { type: "view" });
  }

  function find(id) {
    return state.tasks.find(function (t) { return t.id === id; });
  }

  function replace(id, task) {
    return state.tasks.map(function (t) { return t.id === id ? task : t; });
  }

  function setPrefs(changes) {
    commit({ prefs: Object.assign({}, state.prefs, changes) });
  }

  function add(text) {
    text = text.trim();
    if (!text) return;
    var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var task = { id: id, text: text, done: false, priority: false, paid: 0, doneOn: "" };
    var prefs = state.prefs.filter === "done" ? Object.assign({}, state.prefs, { filter: "all" }) : state.prefs;
    commit({ tasks: state.tasks.concat(task), prefs: prefs }, { type: "add", id: id });
    say("Added " + text);
  }

  function toggle(id) {
    var task = find(id);
    if (task.done) {
      var back = Game.unfinish(state.game, task);
      commit({ tasks: replace(id, back.task), game: back.game }, { type: "undo", id: id, paid: back.paid });
      say("Not done, " + task.text);
      return;
    }
    var r = Game.finish(state.game, task, state.tasks, new Date());
    commit({ tasks: replace(id, r.task), game: r.game }, { type: "finish", id: id, paid: r.paid, badges: r.badges, level: r.level });
    say("Done, " + task.text);
  }

  function rename(id, text) {
    text = text.trim();
    var task = find(id);
    if (!task || !text || text === task.text) return render();
    commit({ tasks: replace(id, Object.assign({}, task, { text: text })) });
  }

  function setPriority(id, on) {
    var task = find(id);
    if (task.done) return;
    commit({ tasks: replace(id, Object.assign({}, task, { priority: on })) }, { type: "priority", id: id });
  }

  // Removing a finished task keeps the XP it earned.
  function remove(ids, message) {
    removed = state.tasks;
    commit({ tasks: state.tasks.filter(function (t) { return ids.indexOf(t.id) < 0; }) }, { type: "remove" });
    toast(message, true);
  }

  function clearDone() {
    var ids = state.tasks.filter(function (t) { return t.done; }).map(function (t) { return t.id; });
    if (ids.length) remove(ids, ids.length + (ids.length === 1 ? " task cleared." : " tasks cleared."));
  }

  // Puts deleted tasks back in place without touching anything done since.
  function undoRemove() {
    if (!removed) return;
    var now = new Map(state.tasks.map(function (t) { return [t.id, t]; }));
    var tasks = removed.map(function (t) { return now.get(t.id) || t; });
    var known = new Set(removed.map(function (t) { return t.id; }));
    tasks = tasks.concat(state.tasks.filter(function (t) { return !known.has(t.id); }));
    hideToast();
    commit({ tasks: tasks });
    $("new").focus();
  }

  /* ---------- Rendering ---------- */

  function visibleTasks() {
    var p = state.prefs;
    var list = state.tasks.filter(function (t) {
      return p.filter === "all" || (p.filter === "done") === t.done;
    });
    // Sorting is an Arcade control. The notebook keeps the order you wrote in.
    if (p.mode === "arcade" && p.sort === "priority") {
      list.sort(function (a, b) { return b.priority - a.priority; });
    } else if (p.mode === "arcade" && p.sort === "az") {
      list.sort(function (a, b) { return a.text.localeCompare(b.text); });
    }
    return list;
  }

  function makeRow(id) {
    var li = document.createElement("li");
    li.className = "task";
    li.dataset.id = id;
    li.innerHTML =
      '<label class="tick"><input type="checkbox"><span class="box"></span></label>' +
      '<button type="button" class="text"><span></span></button>' +
      '<button type="button" class="del"><span aria-hidden="true">&times;</span></button>';
    return li;
  }

  function fillRow(li, task) {
    li.classList.toggle("done", task.done);
    li.classList.toggle("priority", task.priority);
    var box = li.querySelector(".tick input");
    box.checked = task.done;
    box.setAttribute("aria-label", task.text);
    var text = li.querySelector(".text");
    text.firstChild.textContent = task.text;
    text.setAttribute("aria-label", "Edit " + task.text);
    li.querySelector(".del").setAttribute("aria-label", "Delete " + task.text);
    if (arcade && state.prefs.mode === "arcade") arcade.fillRow(li, task);
  }

  // Rows are reused, so focus and running transitions survive a change.
  function render() {
    var list = $("list");
    var shown = visibleTasks();
    var keep = new Set(shown.map(function (t) { return t.id; }));
    rows.forEach(function (li, id) {
      if (!keep.has(id)) { li.remove(); rows.delete(id); }
    });
    shown.forEach(function (task, i) {
      var li = rows.get(task.id);
      if (!li) rows.set(task.id, li = makeRow(task.id));
      fillRow(li, task);
      if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null);
    });

    var open = state.tasks.filter(function (t) { return !t.done; }).length;
    var level = Game.levelInfo(state.game.xp);
    $("foot").hidden = !state.tasks.length;
    $("left").textContent = open ? open + " left" : "All done";
    $("clear").hidden = open === state.tasks.length;
    document.querySelectorAll("#views [data-filter]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.filter === state.prefs.filter));
    });
    $("margin").style.setProperty("--fill", level.progress);
    $("margin").setAttribute("aria-label", "Level " + level.level + ", " + level.toNext + " XP to the next level");
  }

  function renderDate() {
    var now = new Date();
    $("date").dateTime = Game.dayKey(now);
    $("date").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }

  function say(text) {
    $("live").textContent = text;
  }

  function toast(text, canUndo) {
    clearTimeout(toastTimer);
    $("toast-text").textContent = text;
    $("undo").hidden = !canUndo;
    $("toast").hidden = false;
    say(text);
    toastTimer = setTimeout(hideToast, 8000);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    $("toast").hidden = true;
    removed = null;
  }

  function startEdit(li) {
    var task = find(li.dataset.id);
    var button = li.querySelector(".text");
    var input = document.createElement("input");
    var finished = false;
    input.type = "text";
    input.className = "edit";
    input.maxLength = 200;
    input.value = task.text;
    input.setAttribute("aria-label", "Edit task");

    function end(save, refocus) {
      if (finished) return;
      finished = true;
      input.remove();
      button.hidden = false;
      if (save) rename(task.id, input.value);
      if (refocus) button.focus();
    }
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); end(true, true); }
      if (e.key === "Escape") end(false, true);
    });
    input.addEventListener("blur", function () { end(true, false); });
    button.hidden = true;
    button.after(input);
    input.focus();
  }

  /* ---------- Turning the page ---------- */

  function calm() {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function showMode(mode) {
    doc.dataset.mode = mode;
    $("corner").firstChild.textContent = mode === "focus" ? "Score" : "Notebook";
    $("corner").setAttribute("aria-label", mode === "focus" ? "Score, switch to Arcade mode" : "Notebook, switch to Focus mode");
    document.querySelector('meta[name="theme-color"]').content = mode === "focus" ? "#fbfcf9" : "#0d050b";
  }

  function loadFile(tag, attrs) {
    return new Promise(function (resolve, reject) {
      var el = Object.assign(document.createElement(tag), attrs);
      el.onload = resolve;
      el.onerror = function () { el.remove(); reject(new Error("Could not load " + (attrs.src || attrs.href))); };
      document.head.append(el);
    });
  }

  // Plain script and link tags instead of import(), because browsers block
  // modules when index.html is opened straight from a folder.
  function loadArcade() {
    if (arcade) return Promise.resolve();
    var css = $("arcade-css") ? null : loadFile("link", { rel: "stylesheet", href: "css/arcade.css", id: "arcade-css" });
    // petals.js has to run before flower.js, so the scripts load in turn.
    var scripts = ["petals", "flower", "arcade"].reduce(function (before, name) {
      return before.then(function () { return loadFile("script", { src: "js/" + name + ".js" }); });
    }, Promise.resolve());
    return Promise.all([css, scripts]).then(function () {
      arcade = root.InkArcade;
    });
  }

  // Both sides turn on a horizontal axis: a notepad page flips up and over,
  // and so does a digit on the counters. Any key or tap skips the turn.
  function turn(swap) {
    var sheet = $("sheet");
    if (calm() || !sheet.animate) { swap(); return Promise.resolve(); }
    var skipped = false;
    var current = null;
    function half(from, to, ms, easing) {
      if (skipped) return Promise.resolve();
      sheet.style.transformOrigin = "50% " + (scrollY + innerHeight / 2) + "px";
      current = sheet.animate(
        [{ transform: "perspective(1400px) rotateX(" + from + "deg)" }, { transform: "perspective(1400px) rotateX(" + to + "deg)" }],
        { duration: ms, easing: easing, fill: "forwards" }
      );
      return current.finished;
    }
    function skip() { skipped = true; if (current) current.finish(); }
    addEventListener("pointerdown", skip);
    addEventListener("keydown", skip);
    doc.classList.add("turning");
    return half(0, 90, 240, "ease-in").then(function () {
      var first = current;
      swap();
      var second = half(-90, 0, 300, "ease-out");
      if (first) first.cancel();
      return second;
    }).then(function () {
      if (current) current.cancel();
      sheet.style.transformOrigin = "";
      doc.classList.remove("turning");
      removeEventListener("pointerdown", skip);
      removeEventListener("keydown", skip);
    });
  }

  function switchMode() {
    if (turning) return;
    var to = state.prefs.mode === "focus" ? "arcade" : "focus";
    turning = (to === "arcade" ? loadArcade() : Promise.resolve()).then(function () {
      return turn(function () {
        if (to === "focus") arcade.leave();
        showMode(to);
        state = Object.assign({}, state, { prefs: Object.assign({}, state.prefs, { mode: to }) });
        Store.save(state);
        // Counting up waits for reveal(), once the page is facing the reader.
        if (to === "arcade") arcade.enter();
        render();
        scrollTo(0, 0);
      });
    }).then(function () {
      say(to === "arcade" ? "Arcade mode" : "Focus mode");
      if (to === "arcade") arcade.reveal();
    }).catch(function () {
      toast("Arcade mode could not be loaded. Your list is fine.");
    }).then(function () { turning = null; });
  }

  /* ---------- Events ---------- */

  $("add").addEventListener("submit", function (e) {
    e.preventDefault();
    add($("new").value);
    $("new").value = "";
    $("new").focus();
  });

  $("list").addEventListener("change", function (e) {
    if (e.target.matches(".tick input")) toggle(e.target.closest(".task").dataset.id);
  });

  $("list").addEventListener("click", function (e) {
    var button = e.target.closest("button");
    if (!button) return;
    var li = button.closest(".task");
    if (button.matches(".text")) startEdit(li);
    if (button.matches(".del")) {
      var next = li.nextElementSibling || li.previousElementSibling;
      remove([li.dataset.id], "Deleted.");
      (next ? next.querySelector(".tick input") : $("new")).focus();
    }
  });

  $("left").addEventListener("click", function () {
    var open = $("views").hidden;
    $("views").hidden = !open;
    this.setAttribute("aria-expanded", String(open));
  });

  $("views").addEventListener("click", function (e) {
    if (e.target.dataset.filter) setPrefs({ filter: e.target.dataset.filter });
  });
  $("clear").addEventListener("click", function () { clearDone(); $("new").focus(); });
  $("undo").addEventListener("click", undoRemove);
  $("corner").addEventListener("click", switchMode);

  // Another tab changed the list.
  addEventListener("storage", function (e) {
    if (e.key !== Store.KEY || !e.newValue) return;
    var other = Store.parse(e.newValue);
    if (!other) return;
    other.prefs = state.prefs;
    state = other;
    render();
    if (arcade && state.prefs.mode === "arcade") arcade.update({ type: "view" });
  });

  // The page may be left open overnight.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    renderDate();
    if (arcade && state.prefs.mode === "arcade") arcade.update({ type: "view" });
  });

  /* ---------- Start ---------- */

  root.InkApp = {
    state: function () { return state; },
    row: function (id) { return rows.get(id); },
    calm: calm,
    say: say,
    setPrefs: setPrefs,
    setPriority: setPriority,
    clearDone: clearDone,
    // Quiet save, used when Arcade marks its totals as seen.
    setGame: function (game) { state = Object.assign({}, state, { game: game }); Store.save(state); }
  };

  renderDate();
  if (loaded.problem === "broken") toast("The saved list could not be read, so this is a new one. The old data was kept.");
  if (loaded.problem === "blocked") toast("Browser storage is blocked, so tasks will not be saved.");

  if (state.prefs.mode === "arcade") {
    loadArcade().then(function () {
      showMode("arcade");
      arcade.enter();
      render();
      arcade.reveal();
    }).catch(function () {
      state.prefs.mode = "focus";
      showMode("focus");
      render();
      toast("Arcade mode could not be loaded. Your list is fine.");
    });
  } else {
    showMode("focus");
    render();
  }
})(globalThis);
