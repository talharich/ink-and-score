/*
 * The flower in Arcade mode, drawn on a canvas. It is a picture of the list:
 *   an open task         a dashed petal outline
 *   a finished task      a real petal, which stays after the task is cleared
 *   the level            leaves on the stem
 * 50 petals in four layers make a full flower, the same 50 as the Half century
 * badge. The next finished task starts a new one. Everything the canvas shows
 * is also in the list and the numbers, so it is hidden from screen readers.
 */
(function (root) {
  "use strict";

  var App = root.InkApp;
  var Game = root.InkGame;
  var RAD = Math.PI / 180;

  // `zoom` keeps a flower with only its inner layers from looking lost.
  var ZOOM = [1.75, 1.38, 1.14, 1];
  var SIZE = 0.445;          // page size of one unit in petals.js
  var FULL = 50;
  var MOST_OUTLINES = 24;

  // The petals and where they sit. Together they carry one picture of a
  // chimney plant, so every petal has its own place in the flower.
  var PIECES = root.InkPetals.list.map(function (p) {
    var wide = 0;
    for (var i = 0; i < p[9].length; i += 2) wide = Math.max(wide, Math.abs(p[9][i]) / 1000);
    return { layer: p[0], angle: p[1], length: p[2], scale: p[3], x: p[4], y: p[5], w: p[6], h: p[7], base: p[8], edge: p[9], wide: wide };
  });
  var LEAF = root.InkPetals.leaf;
  var INNER = PIECES.filter(function (p) { return p.layer === 0; });
  var OUTER = PIECES.filter(function (p) { return p.layer === ZOOM.length - 1; });

  var art = null;            // promise for the picture and its shadows

  function loadArt() {
    if (art) return art;
    var image = new Image();
    image.src = "art/flower.webp";
    art = image.decode().then(function () {
      // A soft shadow for every petal, made once at half size.
      var shadows = document.createElement("canvas");
      shadows.width = image.width / 2;
      shadows.height = image.height / 2;
      var c = shadows.getContext("2d");
      c.shadowColor = "#0d020f";
      c.shadowBlur = 9;
      c.shadowOffsetX = 5000;
      c.drawImage(image, -5000, 0, shadows.width, shadows.height);
      return { image: image, shadows: shadows };
    });
    art.catch(function () { art = null; });
    return art;
  }

  // Fixed "random" numbers, so the flower looks the same on every visit.
  function chance(n) {
    var x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function apart(a, b) {
    return Math.abs((a - b + 540) % 360 - 180);
  }

  function makeSlots() {
    function slot(piece, angle, over, n) {
      return {
        n: n, ring: piece.layer, over: over, angle: angle, length: piece.length * SIZE, piece: piece,
        state: "", grow: 0, speed: 0, ink: 0, fade: 0, bend: 0, bendSpeed: 0, glow: 0
      };
    }
    var slots = PIECES.map(function (p, n) { return slot(p, p.angle, false, n); });
    // Outlines for the next flower while this one is still in full bloom.
    for (var i = 0; i < MOST_OUTLINES; i++) {
      slots.push(slot(OUTER[i % OUTER.length], 90 + (i * 11 % MOST_OUTLINES + 0.25) * 360 / MOST_OUTLINES, true, FULL + i));
    }
    return slots;
  }

  function create(canvas, lines) {
    var pen = canvas.getContext("2d");
    var list = document.getElementById("list");
    var wide = matchMedia("(min-width: 75rem)");
    var slots = makeSlots();
    var seats = new Map();     // task id -> its petal
    var falling = [];
    var links = new Map();     // task id -> the line from the row to its petal
    var pointer = { x: 0, y: 0, dx: 0, dy: 0, on: false, row: "" };
    var hot = "";
    var lit = null;
    var bloom = -1;
    var petals = 0;
    var open = 0;
    var zoom = 0;
    var view = { k: 1, w: 0, h: 0, cx: 0, cy: 0 };
    var running = true;
    var last = 0;
    var pictures = null;

    /* ---------- Which task has which petal ---------- */

    // Rows on the left get petals on the left, from top to bottom.
    function wanted(i, total) {
      var left = i % 2 === 0;
      var side = left ? Math.ceil(total / 2) : Math.floor(total / 2);
      var a = 90 - (Math.floor(i / 2) + 0.5) * 180 / side;
      return left ? 180 - a : a;
    }

    function drop(slot) {
      if (slot.grow > 0.3 && !App.calm()) {
        falling.push({ slot: slot, x: 0, y: 0, turn: 0, down: -1, side: Math.cos(slot.angle * RAD) * 1.6, left: 1, length: slot.length * zoom, phase: slot.n });
      }
      slot.state = "";
      slot.grow = slot.speed = slot.ink = 0;
    }

    function plan() {
      var state = App.state();
      var total = state.game.done;
      var nextBloom = total ? Math.floor((total - 1) / FULL) : 0;
      if (bloom >= 0 && nextBloom !== bloom) {
        slots.forEach(function (s) { if (s.state === "petal") drop(s); });
        seats.clear();
        slots.forEach(function (s) { s.state = ""; });
      }
      bloom = nextBloom;
      petals = total - bloom * FULL;

      var shown = Array.from(list.children).map(function (li) { return li.dataset.id; });
      var byId = new Map(state.tasks.map(function (t) { return [t.id, t]; }));
      var order = shown.concat(state.tasks.map(function (t) { return t.id; }).filter(function (id) { return shown.indexOf(id) < 0; }));

      // Ticked: the outline becomes the petal. Unticked: the other way round.
      seats.forEach(function (slot, id) {
        var task = byId.get(id);
        if (task && !(task.done && slot.over)) slot.state = task.done ? "petal" : "outline";
        else {
          if (slot.state === "outline") slot.state = "";
          seats.delete(id);
        }
      });
      var taken = new Set(seats.values());

      // Make the number of petals match the number of finished tasks.
      var real = slots.filter(function (s) { return s.state === "petal"; });
      var loose = real.filter(function (s) { return !taken.has(s); });
      for (var extra = real.length - petals; extra > 0; extra--) (loose.pop() || real[extra - 1]).state = "";
      for (var short = petals - real.length; short > 0; short--) {
        var free = slots.filter(function (s) { return !s.state && !s.over; });
        if (!free.length) break;
        // Fill a layer evenly, jumping round it, before starting the next one.
        var ring = free[0].ring;
        var inRing = free.filter(function (s) { return s.ring === ring; });
        inRing[Math.floor(chance(short + ring * 40) * inRing.length)].state = "petal";
      }

      // A new open task gets the nearest free place in the layer being filled.
      var waiting = order.filter(function (id) { return !byId.get(id).done; });
      waiting.slice(0, MOST_OUTLINES).forEach(function (id) {
        if (seats.has(id)) return;
        var free = slots.filter(function (s) { return !s.state; });
        if (!free.length) return;
        var i = order.indexOf(id);
        var ring = free[0].ring;
        var over = free[0].over;
        var angle = wanted(i, order.length);
        // The next layer out may be used early if this one has no room near the row.
        var cost = function (s) { return apart(s.angle, angle) + (s.ring - ring) * 40; };
        var slot = free.filter(function (s) { return s.ring <= ring + 1 && s.over === over; })
          .sort(function (a, b) { return cost(a) - cost(b); })[0];
        slot.state = "outline";
        slot.ink = 0;
        seats.set(id, slot);
      });

      share("outline", order, byId);
      share("petal", order, byId);
      measure();
    }

    // Petals of the same kind look alike, so tasks can swap them to keep the
    // lines short. A task holds on to its petal unless another fits much better.
    function share(kind, order, byId) {
      var ids = order.filter(function (id) { return byId.get(id).done === (kind === "petal") && (kind === "petal" || seats.has(id)); });
      var pool = kind === "outline" ? ids.map(function (id) { return seats.get(id); })
        : slots.filter(function (s) { return s.state === "petal"; });
      var pairs = [];
      ids.forEach(function (id) {
        var angle = wanted(order.indexOf(id), order.length);
        pool.forEach(function (slot) {
          pairs.push({ id: id, slot: slot, cost: apart(angle, slot.angle) - slot.ring * 45 - (seats.get(id) === slot ? 60 : 0) });
        });
        seats.delete(id);
      });
      var used = new Set();
      pairs.sort(function (a, b) { return a.cost - b.cost; }).forEach(function (p) {
        if (seats.has(p.id) || used.has(p.slot)) return;
        seats.set(p.id, p.slot);
        used.add(p.slot);
      });
    }

    /* ---------- Layout ---------- */

    function measure() {
      var w = canvas.clientWidth;
      var h = canvas.clientHeight;
      if (!w || !h) return;
      var dense = Math.min(devicePixelRatio || 1, wide.matches ? 1.5 : 2);
      if (canvas.width !== Math.round(w * dense)) canvas.width = Math.round(w * dense);
      if (canvas.height !== Math.round(h * dense)) canvas.height = Math.round(h * dense);
      var tall = wide.matches ? 650 : 610;      // a shorter stem on phones
      var k = Math.min(h / tall, w / 620);
      view = { k: k, dense: dense, w: w / k, h: h / k, cx: w / k / 2, cy: h / k - tall / 2 - 3 };

      // Where each line starts. Only wide screens have rows beside the flower.
      var keep = new Set();
      if (wide.matches) {
        var page = lines.getBoundingClientRect();
        var box = canvas.getBoundingClientRect();
        view.left = box.left - page.left;
        view.top = box.top - page.top;
        Array.from(list.children).forEach(function (li) {
          var id = li.dataset.id;
          if (!seats.has(id)) return;
          keep.add(id);
          var link = links.get(id);
          if (!link) {
            link = { g: document.createElementNS(lines.namespaceURI, "g"), path: document.createElementNS(lines.namespaceURI, "path"), dot: document.createElementNS(lines.namespaceURI, "circle") };
            link.dot.setAttribute("r", "4");
            link.g.append(link.path, link.dot);
            lines.append(link.g);
            links.set(id, link);
          }
          var row = li.getBoundingClientRect();
          var onLeft = row.left + row.width / 2 < page.left + page.width / 2;
          link.x = (onLeft ? row.right : row.left) - page.left;
          link.y = row.top - page.top + 0.6;
          link.out = onLeft ? 24 : -24;
          // A row lower than the input box keeps its dot but not its line,
          // which would run across the buttons.
          link.short = link.y > view.top + h - 24;
          link.g.classList.toggle("is-done", li.classList.contains("done"));
        });
      }
      links.forEach(function (link, id) {
        if (!keep.has(id)) { link.g.remove(); links.delete(id); }
      });
    }

    /* ---------- Drawing ---------- */

    function sprite(source, scale, p, length, width) {
      var s = length / (p.length * p.scale);
      pen.drawImage(source, p.x * scale, p.y * scale, p.w * scale, p.h * scale, -p.w * s * width / 2, -p.base * s, p.w * s * width, p.h * s);
    }

    // A strongly bent petal is drawn in thin strips, each turned a little more.
    function petal(p, length, width, bend) {
      pen.save();
      pen.rotate(bend / 3 * RAD);
      pen.globalAlpha *= 0.6;
      sprite(pictures.shadows, 0.5, p, length, width);
      pen.restore();
      if (Math.abs(bend) < 3) {
        pen.save();
        pen.rotate(bend / 3 * RAD);
        sprite(pictures.image, 1, p, length, width);
        pen.restore();
        return;
      }
      var STRIPS = 16;
      var tall = p.length * p.scale;
      var s = length / tall;
      var w = p.w * s * width;
      var step = tall / STRIPS;
      var lap = (Math.abs(bend) * w * 0.0014 + 1.5) / s;
      pen.save();
      for (var i = 0; i < STRIPS; i++) {
        var from = p.base - i * step;
        var bottom = i ? from : p.h;
        var top = i === STRIPS - 1 ? 0 : Math.max(0, from - step - lap);
        pen.drawImage(pictures.image, p.x, p.y + top, p.w, bottom - top, -w / 2, (top - from) * s, w, (bottom - top) * s + 0.5);
        pen.translate(0, -step * s);
        pen.rotate(bend * RAD * 2 * (i + 1) / (STRIPS * (STRIPS + 1)));
      }
      pen.restore();
    }

    function edge(p, length, bend) {
      var B = bend * RAD;
      pen.beginPath();
      for (var i = 0; i < p.edge.length; i += 2) {
        var x = p.edge[i] / 1000 * length;
        var u = p.edge[i + 1] / 1000;
        var a = B * u * u;
        pen.lineTo(length * B * u * u * u / 3 + x * Math.cos(a), -length * (u - B * B * Math.pow(u, 5) / 10) + x * Math.sin(a));
      }
      pen.closePath();
    }

    function lengthOf(slot) { return slot.length * zoom; }

    function findHot(sway) {
      var x = pointer.x - view.cx - sway;
      var y = pointer.y - view.cy;
      var far = Math.hypot(x, y);
      var at = Math.atan2(-y, x) / RAD;
      var top = null;
      slots.forEach(function (s) {
        s.near = false;
        if (!pointer.on || !s.state) return;
        var d = (at - s.angle + s.bend / 3) * RAD;
        var along = Math.cos(d) * far;
        var u = along / lengthOf(s);
        if (u < 0.12 || u > 1) return;
        var half = lengthOf(s) * s.piece.wide * Math.sin(Math.PI * Math.pow(u, 1.3));
        if (Math.abs(Math.sin(d) * far) > half + 3) return;
        s.near = true;
        // The one drawn last is the one under the pointer.
        if (!top || s.over > top.over || (s.over === top.over && (s.ring < top.ring || (s.ring === top.ring && s.state === "outline")))) top = s;
      });
      var id = "";
      seats.forEach(function (s, task) { if (s === top) id = task; });
      return id;
    }

    function move(slot, wind, t, isHot) {
      var a = slot.angle * RAD;
      var real = slot.state === "petal" ? 1 : 0;
      slot.speed = (slot.speed + (real - slot.grow) * 0.05) * 0.78;
      slot.grow += slot.speed;
      slot.ink += ((slot.state ? 1 : 0) - slot.ink) * 0.07;
      slot.fade += ((slot.state === "outline" ? 1 : 0) - slot.fade) * 0.12;
      slot.glow += ((isHot ? 1 : 0) - slot.glow) * 0.22;
      var push = slot.near ? pointer.dx * Math.sin(a) + pointer.dy * Math.cos(a) : 0;
      var rest = wind * 1.5 * Math.cos(a + 0.5) + Math.sin(t * 1.9 + slot.n * 1.3) * 0.9;
      slot.bendSpeed = (slot.bendSpeed + push * 0.55 + (rest - slot.bend) * 0.045) * 0.90;
      slot.bend = Math.max(-26, Math.min(26, slot.bend + slot.bendSpeed));
    }

    function rest(slot, isHot) {
      slot.grow = slot.state === "petal" ? 1 : 0;
      slot.ink = slot.state ? 1 : 0;
      slot.fade = slot.state === "outline" ? 1 : 0;
      slot.glow = isHot ? 1 : 0;
      slot.bend = 0;
    }

    function drawSlot(slot) {
      if (!slot.state && slot.fade < 0.02 && slot.grow < 0.02) return;
      var grow = Math.max(0, Math.min(1.12, slot.grow));
      var length = lengthOf(slot) * (1 + 0.05 * slot.glow);
      pen.save();
      pen.rotate((90 - slot.angle) * RAD);
      if (slot.fade > 0.02) {
        edge(slot.piece, length, slot.bend);
        pen.globalAlpha = slot.fade;
        pen.fillStyle = "rgba(251,230,10," + (0.05 + 0.18 * slot.glow) + ")";
        pen.fill();
        pen.strokeStyle = "#fbe60a";
        pen.lineWidth = 1.6 + slot.glow;
        // A new outline is drawn on as one line, then settles into dashes.
        pen.setLineDash(slot.ink < 0.96 ? [length * 2.3 * slot.ink, 2000] : [7, 5]);
        pen.stroke();
        pen.setLineDash([]);
        pen.globalAlpha = 1;
      }
      if (grow > 0.02) {
        petal(slot.piece, length * grow, 0.35 + 0.65 * grow, slot.bend);
        if (slot.glow > 0.03 && grow > 0.9) {
          edge(slot.piece, length * grow, slot.bend);
          pen.globalAlpha = slot.glow;
          pen.strokeStyle = "#fbe60a";
          pen.lineWidth = 2.5;
          pen.stroke();
          pen.globalAlpha = 1;
        }
      }
      pen.restore();
    }

    // The bud is shut and points up at first. While the first layer fills in it
    // opens and shrinks away, which leaves the dark middle of the flower.
    function drawBud(wind) {
      if (open > 0.99) return;
      pen.save();
      pen.globalAlpha = Math.min(1, (1 - open) * 4);
      if (open < 0.3) {
        pen.fillStyle = "#3a1a52";
        pen.beginPath();
        pen.ellipse(0, 2, 18 * (1 - open), 13 * (1 - open), 0, 0, 7);
        pen.fill();
      }
      [[9, 112, 58, 10], [7, 92, 40, 36]].forEach(function (r, layer) {
        for (var j = 0; j < r[0]; j++) {
          var shut = 90 + (j - (r[0] - 1) / 2) * 52 / r[0];
          var apartBy = (r[3] + j * 360 / r[0] - shut + 540) % 360 - 180;
          var angle = shut + apartBy * open;
          pen.save();
          pen.rotate((90 - angle + wind * 1.6 * Math.cos(angle * RAD)) * RAD);
          petal(INNER[(j * 4 + layer * 3) % INNER.length], r[1] + (r[2] - r[1]) * open, 0.8, 0);
          pen.restore();
        }
      });
      pen.restore();
    }

    function drawStem(x, y, sway, wind) {
      var bottom = view.h + 10;
      var top = view.cy;
      pen.lineCap = "round";
      pen.beginPath();
      pen.moveTo(view.cx, bottom);
      pen.quadraticCurveTo(view.cx - 4 + sway * 0.2, (bottom + top) / 2, x, y);
      [["#2b1440", 15], ["#5a2a78", 9], ["#a45bb0", 2]].forEach(function (s) {
        pen.strokeStyle = s[0];
        pen.lineWidth = s[1];
        pen.stroke();
      });
      // One leaf for every level reached.
      var level = Math.min(8, Game.levelInfo(App.state().game.xp).level);
      for (var i = 0; i < level; i++) {
        var up = 0.10 + i * 0.085;
        var side = i % 2 ? 1 : -1;
        var length = 150 - i * 9;
        pen.save();
        pen.translate(view.cx + sway * up * up, bottom - 8 - up * 330);
        pen.rotate((side * (58 - i * 3) + wind * 2.4 * (1 + i * 0.1)) * RAD);
        pen.drawImage(pictures.image, LEAF[0], LEAF[1], LEAF[2], LEAF[3], -length * 0.21, -length, length * 0.42, length);
        pen.restore();
      }
    }

    function drawFalling(x, y, t) {
      falling = falling.filter(function (f) {
        f.down = (f.down + 0.10) * 0.985;
        f.x += f.side + Math.sin(t * 2.6 + f.phase) * 1.5;
        f.y += f.down;
        f.turn += f.side * 0.9;
        f.left -= 0.0085;
        pen.save();
        pen.globalAlpha = Math.max(0, Math.min(1, f.left * 2.2));
        pen.translate(x + f.x, y + f.y);
        pen.rotate((90 - f.slot.angle + f.turn) * RAD);
        petal(f.slot.piece, f.length, 0.75 + 0.25 * Math.sin(t * 2.6 + f.phase), 0);
        pen.restore();
        return f.left > 0;
      });
    }

    function drawLinks(x, y, turn) {
      links.forEach(function (link, id) {
        var slot = seats.get(id);
        if (!slot) return;
        var a = (slot.angle - turn - slot.bend * 0.21) * RAD;
        var far = lengthOf(slot) * 0.80;
        var px = (view.left + (x + Math.cos(a) * far) * view.k).toFixed(1);
        var py = (view.top + (y - Math.sin(a) * far) * view.k).toFixed(1);
        link.path.setAttribute("d", "M" + link.x + " " + link.y + "h" + link.out + (link.short ? "" : "L" + px + " " + py));
        link.dot.setAttribute("cx", px);
        link.dot.setAttribute("cy", py);
        link.g.classList.toggle("is-hot", id === hot);
      });
    }

    function draw(t) {
      if (!pictures || !view.w) return;
      var calm = App.calm();
      var wind = calm ? 0 : Math.sin(t * 0.7) + 0.5 * Math.sin(t * 1.7 + 1);
      var sway = wind * 8;
      var turn = wind * 1.6;
      var x = view.cx + sway;
      var y = view.cy + Math.abs(wind) * 1.5;

      var widest = slots.reduce(function (most, s) { return s.state && !s.over ? Math.max(most, s.ring) : most; }, 0);
      var opened = Math.min(1, petals / INNER.length);
      if (calm || !zoom) { zoom = ZOOM[widest]; open = opened; }
      zoom += (ZOOM[widest] - zoom) * 0.06;
      open += (opened - open) * 0.06;

      var under = findHot(sway);
      hot = under || pointer.row;
      canvas.style.cursor = under ? "pointer" : "";
      var row = under ? App.row(under) || null : null;
      if (row !== lit) {
        if (lit) lit.classList.remove("lit");
        if (row) row.classList.add("lit");
        lit = row;
      }

      pen.setTransform(view.dense * view.k, 0, 0, view.dense * view.k, 0, 0);
      pen.clearRect(0, 0, view.w, view.h);
      drawStem(x, y, sway, wind);
      pen.save();
      pen.translate(x, y);
      pen.rotate(turn * RAD);
      var hotSlot = seats.get(hot);
      slots.forEach(function (s) { if (calm) rest(s, s === hotSlot); else move(s, wind, t, s === hotSlot); });
      for (var ring = ZOOM.length - 1; ring >= 0; ring--) {
        [false, true].forEach(function (outline) {
          slots.forEach(function (s) { if (s.ring === ring && !s.over && (s.state === "outline") === outline) drawSlot(s); });
        });
      }
      slots.forEach(function (s) { if (s.over) drawSlot(s); });
      drawBud(wind);
      pen.restore();
      drawFalling(x, y, t);
      drawLinks(x, y, turn);
      pointer.dx *= 0.6;
      pointer.dy *= 0.6;
    }

    function tick(now) {
      if (!running) return;
      // About 30 frames a second is plenty for a slow sway. Off screen, none.
      if (now - last > 30 && canvas.getBoundingClientRect().bottom > 0) { last = now; draw(now / 1000); }
      if (!App.calm()) requestAnimationFrame(tick);
    }

    function redraw() {
      if (running && App.calm()) draw(0);
    }

    /* ---------- Pointer ---------- */

    canvas.addEventListener("pointermove", function (e) {
      var box = canvas.getBoundingClientRect();
      var x = (e.clientX - box.left) / view.k;
      var y = (e.clientY - box.top) / view.k;
      if (pointer.on) { pointer.dx += (x - pointer.x) * 0.5; pointer.dy += (y - pointer.y) * 0.5; }
      pointer.x = x;
      pointer.y = y;
      pointer.on = true;
      redraw();
    });
    ["pointerleave", "pointercancel"].forEach(function (name) {
      canvas.addEventListener(name, function () { pointer.on = false; redraw(); });
    });
    // A tap while scrolling on a phone must not tick a task, so mouse and pen only.
    canvas.addEventListener("click", function (e) {
      var row = e.pointerType !== "touch" && lit;
      if (row) row.querySelector(".tick input").click();
    });

    function overRow(e) {
      var li = e.type === "pointerover" ? e.target.closest(".task") : null;
      pointer.row = li ? li.dataset.id : "";
      redraw();
    }
    list.addEventListener("pointerover", overRow);
    list.addEventListener("pointerout", overRow);

    var sizes = new ResizeObserver(function () { measure(); redraw(); });
    sizes.observe(canvas);
    sizes.observe(list);

    loadArt().then(function (loaded) {
      if (!running) return;
      pictures = loaded;
      measure();
      // On a reload the petals are simply there. After a page turn they grow in.
      slots.forEach(function (s) { rest(s, false); });
      requestAnimationFrame(tick);
    }).catch(function () { /* no picture, but the list still works */ });

    return {
      update: function () { plan(); redraw(); },
      petals: function () { return petals; },
      stop: function () {
        running = false;
        sizes.disconnect();
        list.removeEventListener("pointerover", overRow);
        list.removeEventListener("pointerout", overRow);
        if (lit) lit.classList.remove("lit");
      }
    };
  }

  root.InkFlower = { create: create, FULL: FULL };
})(globalThis);
