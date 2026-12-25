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

  // The petals and where they sit. Each one is shaded for its own place.
  var PIECES = root.InkPetals.list.map(function (p) {
    var wide = 0;
    for (var i = 0; i < p[9].length; i += 2) wide = Math.max(wide, Math.abs(p[9][i]) / 1000);
    return { layer: p[0], angle: p[1], length: p[2], scale: p[3], x: p[4], y: p[5], w: p[6], h: p[7], base: p[8], edge: p[9], wide: wide };
  });
  var LEAF = root.InkPetals.leaf;
  var INNER = PIECES.filter(function (p) { return p.layer === 0; });
  var SHEATH = PIECES.filter(function (p) { return p.layer === 2; });    // wraps the bud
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

  // 0 to 1 with a soft start and a soft landing.
  function ease(x) {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  }

  function makeSlots() {
    function slot(piece, angle, over, n) {
      return {
        n: n, ring: piece.layer, over: over, angle: angle, length: piece.length * SIZE, piece: piece,
        state: "", grow: 0, wait: 0, ink: 0, fade: 0, bend: 0, speed: 0, glow: 0,
        // Outer petals are longer, so they are softer and swing slower.
        give: [3.5, 5, 7, 9][piece.layer], beat: [10.5, 8.8, 7.4, 6.2][piece.layer] * (0.88 + 0.24 * chance(n))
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
    var clock = 0;
    var spare = 0;
    var gust = { start: 1.2, length: 2.4, power: 0.8 };
    var stem = { at: 0, speed: 0 };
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
      if (slot.grow > 0.5 && !App.calm()) {
        // They come loose one at a time, the outer layer first.
        falling.push({
          slot: slot, age: -(3 - slot.ring) * 0.6 - chance(slot.n + 40) * 1.5, x: 0, y: 0, length: slot.length * zoom,
          swing: chance(slot.n + 7) * 6.28, rate: 2.3 + 1.6 * chance(slot.n + 21), heavy: 0.75 + 0.5 * chance(slot.n + 63),
          lie: (chance(slot.n + 11) - 0.5) * 70
        });
        falling.sort(function (a, b) { return b.slot.ring - a.slot.ring || a.slot.n - b.slot.n; });
      }
      slot.state = "";
      slot.grow = slot.ink = slot.wait = 0;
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
        var next = inRing[Math.floor(chance(short + ring * 40) * inRing.length)];
        next.state = "petal";
        next.wait = (petals - real.length - short) * 0.03;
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

    /* ---------- Movement ---------- */

    // Wind comes in single gusts with quiet between them, never on a loop. A gust
    // crosses the page from left to right, so it reaches each petal in turn.
    function windAt(x, t) {
      var u = (t - gust.start - (x + 320) / 1100) / gust.length;
      var blow = u > 0 && u < 1 ? Math.pow(Math.sin(Math.PI * Math.pow(u, 0.55)), 2) * gust.power : 0;
      // A little uneven air in the quiet moments.
      var i = Math.floor(t * 0.6);
      var air = chance(i + 300) + (chance(i + 301) - chance(i + 300)) * ease(t * 0.6 - i) - 0.5;
      return blow + air * 0.3;
    }

    function moveStem(step) {
      if (clock > gust.start + gust.length + 1) {
        gust = { start: clock + 1.5 + Math.random() * 4.5, length: 1.8 + Math.random() * 1.4, power: 0.45 + Math.random() * 0.55 };
      }
      stem.speed += ((windAt(0, clock) - stem.at) * 9 - stem.speed * 2.1) * step;
      stem.at += stem.speed * step;
    }

    function move(slot, step, isHot) {
      var a = slot.angle * RAD;
      var real = slot.state === "petal";
      if (real && slot.wait > 0) slot.wait -= step;
      else {
        var before = slot.grow;
        slot.grow = Math.max(0, Math.min(1, slot.grow + (real ? step / 1.25 : -step / 0.6)));
        if (before < 0.8 && slot.grow >= 0.8) makeRoom(slot);
      }
      slot.ink = slot.state ? Math.min(1, slot.ink + step / 0.7) : 0;
      slot.fade += ((slot.state === "outline" || (real && slot.grow < 0.6 && slot.fade > 0.02) ? 1 : 0) - slot.fade) * Math.min(1, step * 7);
      slot.glow += ((isHot ? 1 : 0) - slot.glow) * Math.min(1, step * 12);

      // Each petal is a damped spring. Wind and the pointer push it, it swings back.
      var lean = (windAt(Math.cos(a) * lengthOf(slot), clock) - stem.speed * 0.25) * slot.give * (0.95 * Math.sin(a) + 0.3 * Math.cos(a));
      if (slot.near) slot.speed += (pointer.dx * Math.sin(a) + pointer.dy * Math.cos(a)) * slot.give * 0.75;
      slot.speed += ((lean - slot.bend) * slot.beat * slot.beat - slot.speed * slot.beat * 0.62) * step;
      slot.bend = Math.max(-24, Math.min(24, slot.bend + slot.speed * step));
    }

    // A petal that has just opened nudges the ones beside it.
    function makeRoom(slot) {
      slots.forEach(function (s) {
        var side = (s.angle - slot.angle + 540) % 360 - 180;
        if (s === slot || s.state !== "petal" || s.ring !== slot.ring || Math.abs(side) > 50) return;
        s.speed -= (side > 0 ? 1 : -1) * (50 - Math.abs(side)) * 0.7;
      });
    }

    function rest(slot, isHot) {
      slot.grow = slot.state === "petal" ? 1 : 0;
      slot.ink = slot.state ? 1 : 0;
      slot.fade = slot.state === "outline" ? 1 : 0;
      slot.glow = isHot ? 1 : 0;
      slot.bend = slot.speed = slot.wait = 0;
    }

    function drawSlot(slot) {
      if (!slot.state && slot.fade < 0.02 && slot.grow < 0.02) return;
      var length = lengthOf(slot) * (1 + 0.025 * slot.glow);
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
        pen.setLineDash(slot.ink < 1 ? [length * 2.3 * ease(slot.ink), 2000] : [7, 5]);
        pen.stroke();
        pen.setLineDash([]);
        pen.globalAlpha = 1;
      }
      if (slot.grow > 0.01) {
        // It comes out of the middle as a thin folded blade standing up, then
        // lies down into its place while it opens to full width.
        var out = 1 - Math.pow(1 - Math.min(1, slot.grow / 0.75), 3);
        var wide = 0.10 + 0.90 * ease((slot.grow - 0.22) / 0.78);
        var up = Math.max(-40, Math.min(40, ((90 - slot.angle + 540) % 360 - 180) * 0.4)) * (1 - ease(slot.grow / 0.9));
        pen.rotate(-up * RAD);
        petal(slot.piece, length * out, wide, slot.bend + up * 0.35);
        if (slot.glow > 0.03 && slot.grow === 1) {
          edge(slot.piece, length, slot.bend);
          pen.globalAlpha = slot.glow;
          pen.strokeStyle = "#fbe60a";
          pen.lineWidth = 2;
          pen.stroke();
          pen.globalAlpha = 1;
        }
      }
      pen.restore();
    }

    // The bud is shut and points up at first. While the first layer fills in it
    // opens and shrinks away, which leaves the dark middle of the flower.
    function drawBud(sway) {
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
          pen.rotate((90 - angle + sway * 0.15 * Math.sin(angle * RAD)) * RAD);
          petal(layer ? SHEATH[(j * 4 + 3) % SHEATH.length] : INNER[j * 4 % INNER.length], r[1] + (r[2] - r[1]) * open, 0.8, 0);
          pen.restore();
        }
      });
      pen.restore();
    }

    function drawStem(x, y, sway) {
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
        pen.rotate((side * (58 - i * 3) + (stem.at + stem.speed * 0.3) * 5 * (1 + i * 0.1)) * RAD);
        pen.drawImage(pictures.image, LEAF[0], LEAF[1], LEAF[2], LEAF[3], -length * 0.21, -length, length * 0.42, length);
        pen.restore();
      }
    }

    // A loose petal rocks from side to side: it slides one way, stalls, tips over
    // and slides back, and drops fastest in the middle of each slide.
    function moveFalling(step) {
      falling = falling.filter(function (f) {
        f.age += step;
        if (f.age <= 0) return true;
        var speed = Math.min(1, f.age * 1.6);
        f.swing += f.rate * step;
        f.x += (Math.cos(f.swing) * 90 + Math.cos(f.slot.angle * RAD) * 55 + windAt(0, clock) * 60) * speed * step;
        f.y += (80 + 130 * Math.pow(Math.cos(f.swing), 2)) * f.heavy * speed * step;
        return f.y < view.h;
      });
    }

    function drawFalling(x, y) {
      falling.forEach(function (f) {
        var loose = ease(f.age / 1.1);
        var a = f.slot.angle * RAD;
        // Turns about its own middle, from where it was to nearly flat.
        var flat = Math.cos(a) < 0 ? -90 : 90;
        var was = (90 - f.slot.angle + 540) % 360 - 180;
        pen.save();
        pen.translate(x + f.x + Math.cos(a) * f.length / 2, y + f.y - Math.sin(a) * f.length / 2);
        pen.rotate((was + (flat + f.lie - was) * loose + Math.sin(f.swing) * 34 * loose) * RAD);
        pen.translate(0, f.length / 2);
        petal(f.slot.piece, f.length, 1 - loose * (0.15 + 0.45 * Math.abs(Math.sin(f.swing))), Math.cos(f.swing) * 10 * loose);
        pen.restore();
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

    // Always moves in steps of the same size, so fast and slow screens match.
    function advance(seconds) {
      var hotSlot = seats.get(hot);
      for (var left = seconds; left > 0.001; left -= 1 / 60) {
        var step = 1 / 60;
        clock += step;
        moveStem(step);
        slots.forEach(function (s) { move(s, step, s === hotSlot); });
        moveFalling(step);
        zoom += (goal().zoom - zoom) * step * 2.6;
        open += (goal().open - open) * step * 2.2;
        pointer.dx *= 0.72;
        pointer.dy *= 0.72;
      }
    }

    function goal() {
      var widest = slots.reduce(function (most, s) { return s.state && !s.over ? Math.max(most, s.ring) : most; }, 0);
      return { zoom: ZOOM[widest], open: Math.min(1, petals / INNER.length) };
    }

    function draw() {
      if (!pictures || !view.w) return;
      var calm = App.calm();
      if (calm || !zoom) { zoom = goal().zoom; open = goal().open; }
      if (calm) stem.at = stem.speed = 0;
      var sway = stem.at * 17;
      var turn = stem.at * 2.4 + stem.speed * 0.5;
      var x = view.cx + sway;
      var y = view.cy + Math.abs(sway) * 0.08;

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
      drawStem(x, y, sway);
      pen.save();
      pen.translate(x, y);
      pen.rotate(turn * RAD);
      if (calm) slots.forEach(function (s) { rest(s, s === seats.get(hot)); });
      for (var ring = ZOOM.length - 1; ring >= 0; ring--) {
        [false, true].forEach(function (outline) {
          slots.forEach(function (s) { if (s.ring === ring && !s.over && (s.state === "outline") === outline) drawSlot(s); });
        });
      }
      slots.forEach(function (s) { if (s.over) drawSlot(s); });
      drawBud(sway);
      pen.restore();
      drawFalling(x, y);
      drawLinks(x, y, turn);
    }

    function tick(now) {
      if (!running) return;
      if (App.calm()) { draw(); return; }
      // Nothing is drawn while the flower is scrolled out of view.
      if (canvas.getBoundingClientRect().bottom > 0) {
        spare = Math.min(0.1, spare + (now - last) / 1000);
        var steps = Math.floor(spare * 60);
        spare -= steps / 60;
        if (steps) { advance(steps / 60); draw(); }
      }
      last = now;
      requestAnimationFrame(tick);
    }

    function redraw() {
      if (running && App.calm()) draw();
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
      last = performance.now();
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
