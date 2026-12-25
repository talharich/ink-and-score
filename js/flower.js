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

  // Layers from the middle outwards. `zoom` keeps a small flower from looking lost.
  var RINGS = [
    { count: 9, length: 105, width: 0.60, zoom: 1.75, sheet: 300 },
    { count: 12, length: 170, width: 0.53, zoom: 1.38, sheet: 400 },
    { count: 14, length: 235, width: 0.45, zoom: 1.14, sheet: 500 },
    { count: 15, length: 296, width: 0.39, zoom: 1, sheet: 600 }
  ];
  var FULL = 50;
  var MOST_OUTLINES = 24;
  var CELL = 220;            // width of one petal in art/flower.webp, three per layer
  var SHEET_HEIGHT = 620;
  var PAD = 10;

  // Edge of each drawn petal: x in thousandths of the cell, y in thousandths of the length.
  var EDGES = [
    [-18,6,-30,64,-56,128,-92,190,-139,261,-184,326,-220,387,-256,448,-276,510,-278,573,-284,641,-271,705,-245,764,-200,827,-144,888,-75,961,-12,1005,57,970,144,903,198,831,248,769,282,709,295,641,291,569,277,516,260,458,221,391,184,326,144,263,107,194,75,128,27,60,-7,-4],
    [4,-5,-38,70,-79,140,-113,197,-147,253,-187,321,-225,386,-257,456,-275,516,-280,575,-289,644,-286,711,-268,770,-224,833,-154,898,-74,965,-12,1004,56,965,144,895,208,831,250,766,278,703,300,642,312,582,286,510,262,452,233,385,203,316,151,247,101,184,55,122,23,61,-3,-8],
    [-11,6,-52,70,-84,134,-114,196,-139,255,-177,316,-222,385,-251,451,-271,516,-290,582,-296,645,-294,704,-266,771,-221,840,-155,910,-74,970,-9,1009,59,965,144,892,211,827,251,768,278,701,290,639,284,570,282,506,265,440,236,375,203,311,161,247,121,188,77,124,37,63,-13,5],
    [8,5,-35,65,-84,126,-124,191,-166,261,-209,325,-255,388,-290,450,-320,508,-325,574,-334,646,-328,712,-293,779,-239,843,-162,903,-68,967,16,1003,85,968,162,903,245,839,296,774,332,708,349,645,338,582,318,516,290,455,259,388,220,322,178,255,136,186,84,121,36,61,-14,4],
    [-11,5,-33,69,-63,134,-119,198,-165,256,-210,318,-257,387,-295,450,-322,516,-342,579,-345,639,-333,699,-300,769,-248,842,-169,902,-83,964,-7,1001,70,965,169,897,249,838,296,768,321,703,339,642,343,578,315,519,287,452,246,387,203,316,171,249,131,190,87,124,46,58,8,-3],
    [0,4,-35,71,-86,133,-128,198,-166,260,-211,326,-263,384,-299,444,-323,515,-328,583,-338,642,-330,704,-299,760,-240,829,-167,899,-68,964,1,1001,65,966,163,898,238,835,304,776,339,713,345,648,345,582,319,518,293,447,256,389,212,324,166,255,110,190,63,126,36,63,19,3],
    [17,10,-36,66,-91,126,-139,189,-183,254,-233,316,-293,384,-340,446,-355,513,-355,579,-370,641,-351,700,-315,768,-263,834,-188,901,-84,969,4,1004,86,965,191,900,258,835,316,769,355,708,373,647,370,585,343,515,310,456,279,385,233,317,184,251,128,190,79,131,29,69,-9,1],
    [-4,7,-43,72,-94,136,-151,194,-208,256,-246,315,-279,382,-327,445,-370,509,-381,575,-376,642,-345,709,-315,775,-264,838,-182,900,-82,967,6,1007,91,967,198,896,286,828,333,769,358,706,367,641,351,576,342,514,319,449,277,384,219,318,180,250,128,188,94,127,40,63,-10,-4],
    [1,-5,-29,65,-80,132,-128,192,-177,252,-218,314,-270,379,-319,444,-343,513,-350,575,-357,641,-347,700,-306,762,-257,823,-182,898,-81,969,-1,1009,75,970,176,898,254,833,311,771,349,708,374,645,376,581,362,511,329,451,288,386,237,319,187,255,139,191,94,126,46,66,16,1],
    [25,-1,-22,65,-71,134,-126,192,-197,253,-250,319,-296,390,-335,452,-353,516,-361,579,-364,643,-347,708,-330,775,-285,837,-208,900,-78,963,15,999,95,965,186,901,267,832,325,767,368,704,388,644,377,582,380,518,337,448,305,385,249,318,190,254,140,192,73,132,28,65,-24,-3],
    [23,5,-25,69,-79,132,-136,194,-205,256,-247,319,-288,385,-321,446,-346,511,-378,572,-379,638,-364,705,-333,771,-285,834,-197,899,-83,962,0,994,82,955,204,893,291,829,345,773,381,714,395,644,402,579,389,513,346,448,302,382,256,316,193,257,126,198,65,135,26,72,-3,4],
    [-2,6,-42,66,-68,126,-114,191,-183,257,-246,324,-283,389,-329,454,-363,521,-378,583,-388,650,-377,715,-342,779,-284,840,-192,903,-87,970,-2,1004,75,963,174,896,263,830,339,770,376,707,377,642,374,574,355,508,328,442,289,383,248,313,195,252,140,192,92,134,50,70,17,10]
  ];

  var art = null;            // promise for the picture and its shadows

  function loadArt() {
    if (art) return art;
    var image = new Image();
    image.src = "art/flower.webp";
    art = image.decode().then(function () {
      // One soft shadow per petal, made once at half size.
      var shadows = document.createElement("canvas");
      shadows.width = CELL * 6;
      shadows.height = SHEET_HEIGHT / 2;
      var c = shadows.getContext("2d");
      c.shadowColor = "#12030f";
      c.shadowBlur = 9;
      c.shadowOffsetX = 5000;
      c.drawImage(image, 0, 0, CELL * 12, SHEET_HEIGHT, -5000, 0, CELL * 6, SHEET_HEIGHT / 2);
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
    var slots = [];
    function add(ring, angle, over) {
      var n = slots.length;
      var r = RINGS[ring];
      slots.push({
        n: n, ring: ring, over: over, angle: angle + (chance(n) - 0.5) * 11,
        length: r.length * (0.91 + 0.15 * chance(n + 90)), sprite: ring * 3 + n % 3,
        state: "", grow: 0, speed: 0, ink: 0, fade: 0, bend: 0, bendSpeed: 0, glow: 0
      });
    }
    RINGS.forEach(function (r, ring) {
      for (var i = 0; i < r.count; i++) add(ring, 90 + (i + 0.5 * (ring % 2)) * 360 / r.count, false);
    });
    // Outlines for the next flower while this one is still in full bloom.
    for (var i = 0; i < MOST_OUTLINES; i++) add(3, 90 + (i * 11 % MOST_OUTLINES + 0.25) * 360 / MOST_OUTLINES, true);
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

    function sprite(source, scale, n, length, width) {
      var tall = RINGS[Math.floor(n / 3)].sheet;
      var s = length / tall;
      pen.drawImage(source, n * CELL * scale, (SHEET_HEIGHT - tall - 2 * PAD) * scale, CELL * scale, (tall + 2 * PAD) * scale,
        -CELL * s * width / 2, -(tall + PAD) * s, CELL * s * width, (tall + 2 * PAD) * s);
    }

    // A strongly bent petal is drawn in thin strips, each turned a little more.
    function petal(n, length, width, bend) {
      pen.save();
      pen.rotate(bend / 3 * RAD);
      pen.globalAlpha *= 0.75;
      sprite(pictures.shadows, 0.5, n, length, width);
      pen.restore();
      if (Math.abs(bend) < 3) {
        pen.save();
        pen.rotate(bend / 3 * RAD);
        sprite(pictures.image, 1, n, length, width);
        pen.restore();
        return;
      }
      var STRIPS = 16;
      var tall = RINGS[Math.floor(n / 3)].sheet;
      var s = length / tall;
      var w = CELL * s * width;
      var step = tall / STRIPS;
      var lap = (Math.abs(bend) * w * 0.0014 + 1.5) / s;
      pen.save();
      for (var i = 0; i < STRIPS; i++) {
        var bottom = SHEET_HEIGHT - PAD - i * step + (i ? 0 : PAD);
        var top = Math.max(0, SHEET_HEIGHT - PAD - (i + 1) * step - (i === STRIPS - 1 ? PAD : lap));
        pen.drawImage(pictures.image, n * CELL, top, CELL, bottom - top, -w / 2, (top - (SHEET_HEIGHT - PAD - i * step)) * s, w, (bottom - top) * s + 0.5);
        pen.translate(0, -step * s);
        pen.rotate(bend * RAD * 2 * (i + 1) / (STRIPS * (STRIPS + 1)));
      }
      pen.restore();
    }

    function edge(n, length, width, bend) {
      var w = CELL * length / RINGS[Math.floor(n / 3)].sheet * width;
      var B = bend * RAD;
      pen.beginPath();
      for (var i = 0; i < EDGES[n].length; i += 2) {
        var x = EDGES[n][i] / 1000 * w;
        var u = EDGES[n][i + 1] / 1000;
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
        var half = lengthOf(s) * RINGS[s.ring].width * 0.36 * Math.sin(Math.PI * Math.pow(u, 1.3));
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
      pen.translate(0, -8);
      if (slot.fade > 0.02) {
        edge(slot.sprite, length, 1, slot.bend);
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
        petal(slot.sprite, length * grow, 0.35 + 0.65 * grow, slot.bend);
        if (slot.glow > 0.03 && grow > 0.9) {
          edge(slot.sprite, length * grow, 1, slot.bend);
          pen.globalAlpha = slot.glow;
          pen.strokeStyle = "#fbe60a";
          pen.lineWidth = 2.5;
          pen.stroke();
          pen.globalAlpha = 1;
        }
      }
      pen.restore();
    }

    // The bud is shut and points up at first. It opens with the first layer.
    function drawBud(wind) {
      [[9, 104, 60, 10], [7, 86, 42, 36]].forEach(function (r) {
        for (var j = 0; j < r[0]; j++) {
          var shut = 90 + (j - (r[0] - 1) / 2) * 52 / r[0];
          var apartBy = (r[3] + j * 360 / r[0] - shut + 540) % 360 - 180;
          var angle = shut + apartBy * open;
          pen.save();
          pen.rotate((90 - angle + wind * 1.6 * Math.cos(angle * RAD)) * RAD);
          petal(j % 3, r[1] + (r[2] * Math.min(zoom, 1.35) - r[1]) * open, 1, 0);
          pen.restore();
        }
      });
      if (open < 0.05) {
        pen.fillStyle = "#4d2465";
        pen.beginPath();
        pen.ellipse(0, 2, 19, 13, 0, 0, 7);
        pen.fill();
        return;
      }
      for (var k = 0; k < 40; k++) {
        var out = Math.sqrt(k) * 3.4 * open;
        pen.fillStyle = k % 3 ? "#fbe60a" : "#ffb52e";
        pen.beginPath();
        pen.arc(Math.cos(k * 2.39996) * out, Math.sin(k * 2.39996) * out, (2.4 - k * 0.02) * Math.min(1, open * 1.6), 0, 7);
        pen.fill();
      }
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
        pen.drawImage(pictures.image, CELL * 12, 0, 260, SHEET_HEIGHT, -length * 0.21, -length, length * 0.42, length);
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
        petal(f.slot.sprite, f.length, 0.75 + 0.25 * Math.sin(t * 2.6 + f.phase), 0);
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
      var opened = Math.min(1, petals / RINGS[0].count);
      if (calm || !zoom) { zoom = RINGS[widest].zoom; open = opened; }
      zoom += (RINGS[widest].zoom - zoom) * 0.06;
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
      for (var ring = RINGS.length - 1; ring >= 0; ring--) {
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
