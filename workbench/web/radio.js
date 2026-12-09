// The fake EdgeTX a script runs in on the workbench: the JS half.
// Draws on a canvas the size of the radio's screen and turns mouse and
// keys into EdgeTX events; edgetx.lua sets up the Lua side. Fonts are
// Roboto, which EdgeTX's colour fonts are made from, at sizes close to
// the radio's but not equal: text widths can be a few pixels off.
//
// window.bench is the API the page and the driver (driver.js) use.

(function () {
  const { lua, lauxlib, lualib, to_luastring, interop } = fengari;

  const SLOTS = ['PRIMARY1', 'PRIMARY2', 'PRIMARY3', 'SECONDARY1', 'SECONDARY2',
    'SECONDARY3', 'FOCUS', 'EDIT', 'ACTIVE', 'WARNING', 'DISABLED'];
  // [font px, line height] by the size field, (flags >> 8) & 0xF:
  // STD, TIN, SML, MID, DBL, XXL
  const FONTS = [[15, 20], [9, 12], [12, 15], [21, 27], [30, 38], [62, 74]];
  const F = { INVERS: 0x01, RIGHT: 0x04, CENTER: 0x08, SHADOWED: 0x80,
    BLINK: 0x1000, BOLD: 0x2000, VCENTER: 0x4000, RGB: 0x8000 };
  const TICK_MS = 10; // getTime() unit
  const STEP_MS = 50; // a Lua run every 50 ms, like the radio's

  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const from565 = (v) => {
    const r = (v >> 11) & 31, g = (v >> 5) & 63, b = v & 31;
    return hex(((r * 255 / 31) << 16 | (g * 255 / 63) << 8 | (b * 255 / 31)) >>> 0);
  };
  const to565 = (h) => {
    const n = parseInt(h.slice(1), 16);
    return ((n >> 19) & 31) << 11 | ((n >> 10) & 63) << 5 | ((n >> 3) & 31);
  };

  function syncGet(url) {
    const x = new XMLHttpRequest();
    x.open('GET', url, false);
    x.send();
    return x.status === 200 ? x.responseText : undefined;
  }

  // What Lua calls, as R:fn(...): `this` is the radio.
  class Radio {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.files = new Map(); // SD writes, kept across reloads
      this.overrides = {};
      this.logs = [];
      this.errors = [];
      this.draws = [];
      this.now = 0;
    }

    color(f) {
      const v = f >>> 16;
      if (f & F.RGB) return from565(v);
      if (v === 12) return this.overrides.CUSTOM || '#000000';
      const slot = SLOTS[(v || 1) - 1] || 'PRIMARY1';
      return this.overrides[slot] || this.theme.colors[slot] || '#ff00ff';
    }

    font(f) {
      const [px, lh] = FONTS[(f >> 8) & 0xF] || FONTS[0];
      return { css: `${f & F.BOLD ? 700 : 400} ${px}px Roboto`, px, lh };
    }

    // Drawing (all coordinates relative to the widget zone, if any).
    clear(c) {
      this.draws = [];
      const ctx = this.ctx;
      ctx.fillStyle = this.color(c);
      ctx.fillRect(0, 0, this.zw, this.zh);
    }
    text(x, y, s, f) {
      const ctx = this.ctx, fo = this.font(f);
      ctx.font = fo.css;
      const w = Math.round(ctx.measureText(s).width);
      let tx = x, ty = y;
      if (f & F.RIGHT) tx = x - w;
      else if (f & F.CENTER) tx = x - Math.round(w / 2);
      if (f & F.VCENTER) ty = y - Math.round(fo.lh / 2);
      let col = this.color(f);
      this.draws.push({ op: 'text', x: tx, y: ty, w, h: fo.lh, text: s, color: col, flags: f });
      if ((f & F.BLINK) && Math.floor(this.now / 50) % 2) return;
      if (f & F.INVERS) {
        ctx.fillStyle = this.color(7 << 16); // FOCUS
        ctx.fillRect(tx - 2, ty, w + 4, fo.lh);
        if ((f >>> 16) === 0) col = this.color(2 << 16); // PRIMARY2
      }
      ctx.textBaseline = 'top';
      const dy = ty + Math.round((fo.lh - fo.px) / 2) - 1;
      if (f & F.SHADOWED) { ctx.fillStyle = '#000'; ctx.fillText(s, tx + 1, dy + 1); }
      ctx.fillStyle = col;
      ctx.fillText(s, tx, dy);
    }
    textW(s, f) { this.ctx.font = this.font(f).css; return Math.round(this.ctx.measureText(s).width); }
    textH(f) { return this.font(f).lh; }
    fill(x, y, w, h, f, t) {
      const ctx = this.ctx;
      ctx.globalAlpha = 1 - Math.min(15, Math.max(0, t)) / 16;
      ctx.fillStyle = this.color(f);
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      this.draws.push({ op: 'fill', x, y, w, h, color: ctx.fillStyle });
    }
    rect(x, y, w, h, f, t) {
      const ctx = this.ctx;
      ctx.fillStyle = this.color(f);
      ctx.fillRect(x, y, w, t); ctx.fillRect(x, y + h - t, w, t);
      ctx.fillRect(x, y, t, h); ctx.fillRect(x + w - t, y, t, h);
      this.draws.push({ op: 'rect', x, y, w, h, color: ctx.fillStyle });
    }
    line(x1, y1, x2, y2, p, f) {
      const ctx = this.ctx;
      ctx.fillStyle = ctx.strokeStyle = this.color(f);
      if (p === 0 && (x1 === x2 || y1 === y2)) {
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1) + 1, Math.abs(y2 - y1) + 1);
        return;
      }
      ctx.setLineDash(p ? [2, 2] : []);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x1 + 0.5, y1 + 0.5); ctx.lineTo(x2 + 0.5, y2 + 0.5); ctx.stroke();
      ctx.setLineDash([]);
    }
    circle(x, y, r, f, filled) {
      const ctx = this.ctx;
      ctx.fillStyle = ctx.strokeStyle = this.color(f);
      ctx.beginPath(); ctx.arc(x + 0.5, y + 0.5, r, 0, Math.PI * 2);
      filled ? ctx.fill() : ctx.stroke();
    }
    tri(x1, y1, x2, y2, x3, y3, f, filled) {
      const ctx = this.ctx;
      ctx.fillStyle = ctx.strokeStyle = this.color(f);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
      filled ? ctx.fill() : ctx.stroke();
    }
    // EdgeTX angles: degrees, 0 at 12 o'clock, clockwise. inner: 0 is a
    // line, -1 a pie, else an annulus.
    arc(x, y, r, inner, a1, a2, f) {
      const ctx = this.ctx, rad = (a) => (a - 90) * Math.PI / 180;
      ctx.fillStyle = ctx.strokeStyle = this.color(f);
      ctx.beginPath();
      if (inner === 0) { ctx.arc(x, y, r, rad(a1), rad(a2)); ctx.stroke(); return; }
      if (inner < 0) { ctx.moveTo(x, y); ctx.arc(x, y, r, rad(a1), rad(a2)); ctx.closePath(); ctx.fill(); return; }
      ctx.arc(x, y, r, rad(a1), rad(a2)); ctx.arc(x, y, inner, rad(a2), rad(a1), true); ctx.closePath(); ctx.fill();
    }
    bitmap(x, y, path, w, h) {
      const ctx = this.ctx;
      ctx.strokeStyle = '#f0f'; ctx.setLineDash([3, 3]);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); ctx.setLineDash([]);
      this.draws.push({ op: 'bitmap', x, y, w, h, text: path });
    }
    setColor(i, c) {
      const v = i >>> 16, slot = v === 12 ? 'CUSTOM' : SLOTS[v - 1];
      if (slot !== 'CUSTOM') this.warn(`lcd.setColor(COLOR_THEME_${slot}) changes it for the whole radio, not just this script`);
      this.overrides[slot] = this.color(c);
    }
    getColor(i) { return (to565(this.color(i)) << 16 | F.RGB) >>> 0; }
    exitFullScreen() { if (this.kind === 'widget') this.fullscreen = false; bench.changed(); }

    log(s) { this.logs.push(s); bench.changed(); }
    warn(s) { if (!this.logs.includes('! ' + s)) this.log('! ' + s); }
    error(s) { this.errors.push(s); bench.changed(); }

    // The SD card.
    sdRead(p) {
      if (this.files.has(p)) return this.files.get(p);
      return syncGet('sd' + encodeURI(p) + '?t=' + Date.now());
    }
    sdWrite(p, s) { this.files.set(p, s); }
    // What's in an SD folder: config.json lists every file.
    sdList(p) {
      const dir = p.replace(/\/?$/, '/'), names = new Set();
      for (const f of [...window.benchConfig.files, ...this.files.keys()]) {
        if (f.startsWith(dir)) names.add(f.slice(dir.length).split('/')[0]);
      }
      return [...names].join('\n');
    }
  }

  const KEYS = {
    Enter: 'ENTER', Escape: 'EXIT', Backspace: 'EXIT',
    ArrowDown: 'NEXT', ArrowRight: 'NEXT', ArrowUp: 'PREV', ArrowLeft: 'PREV',
    PageDown: 'NEXT_PAGE', PageUp: 'PREV_PAGE', m: 'MENU', s: 'SYS', t: 'TELEM', o: 'MODEL',
  };

  // The bench: one script on one radio, stepped by a timer or by hand.
  const bench = {
    radio: null,
    opts: null,
    L: null,
    history: [], // input since load, for replaying after a reload
    listeners: [],
    timer: null,
    left: false,

    changed() { for (const f of this.listeners) f(); },

    // opts: {script, kind: 'tool'|'widget', w, h, zw, zh, fullscreen,
    //        theme: {name, colors}, preludes: [sd paths], manual}
    load(opts) {
      const r = this.radio;
      this.opts = opts = Object.assign({}, opts);
      this.stop();
      r.theme = opts.theme;
      r.w = opts.w; r.h = opts.h;
      r.kind = opts.kind || 'tool';
      r.fullscreen = r.kind === 'tool' || !!opts.fullscreen;
      this.layout();
      r.overrides = {};
      r.logs = []; r.errors = []; r.draws = [];
      r.now = 0;
      this.left = false;
      this.history = [];
      this.boot();
      for (const p of opts.preludes || []) this.dofile(p);
      if (!r.errors.length) this.call('bench_load', opts.script, r.kind, r.zw, r.zh);
      this.step(0);
      if (!opts.manual) this.start();
      this.changed();
    },

    // Re-reads every file; replays the input since load, so the screen
    // comes back where it was.
    reload(replay = true) {
      const h = this.history, manual = this.opts.manual;
      this.load(Object.assign({}, this.opts, { manual: true }));
      if (replay) for (const e of h) this.input(e);
      this.opts.manual = manual;
      if (!manual) this.start();
      this.changed();
    },

    layout() {
      const r = this.radio, o = this.opts;
      const full = r.kind === 'tool' || r.fullscreen;
      r.zw = full ? o.w : o.zw; r.zh = full ? o.h : o.zh;
      r.zx = full ? 0 : Math.round((o.w - r.zw) / 2);
      r.zy = full ? 0 : Math.round((o.h - r.zh) / 2);
      r.canvas.width = o.w; r.canvas.height = o.h;
    },

    boot() {
      const L = this.L = lauxlib.luaL_newstate();
      lualib.luaL_openlibs(L);
      lauxlib.luaL_requiref(L, to_luastring('js'), interop.luaopen_js, 1);
      lua.lua_pop(L, 1);
      this.dostring(syncGet('edgetx.lua?t=' + Date.now()), '@edgetx.lua');
    },

    dostring(src, name) {
      const L = this.L;
      if (lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring(name)) !== 0 ||
          lua.lua_pcall(L, 0, 0, 0) !== 0) {
        this.radio.error(lua.lua_tojsstring(L, -1));
        lua.lua_pop(L, 1);
      }
    },

    dofile(p) {
      const s = this.radio.sdRead(p);
      if (s === undefined) this.radio.error(p + ': not found');
      else this.dostring(s, '@' + p);
    },

    call(name, ...args) {
      const L = this.L;
      lua.lua_getglobal(L, to_luastring(name));
      for (const a of args) {
        if (typeof a === 'number' && Number.isInteger(a)) lua.lua_pushinteger(L, a);
        else interop.push(L, a);
      }
      if (lua.lua_pcall(L, args.length, 1, 0) !== 0) {
        this.radio.error(lua.lua_tojsstring(L, -1));
        lua.lua_pop(L, 1);
        return undefined;
      }
      const v = interop.tojs(L, -1);
      lua.lua_pop(L, 1);
      return v;
    },

    // One run of the script. touch: {x, y, startX, startY, slideX, slideY, tapCount}
    step(event, touch) {
      const r = this.radio, ctx = r.ctx;
      if (this.left || r.errors.length) return;
      r.now += STEP_MS / TICK_MS;
      ctx.save();
      if (r.kind === 'widget') {
        ctx.fillStyle = r.color(6 << 16); // SECONDARY3: the main view
        ctx.fillRect(0, 0, r.w, r.h);
        ctx.translate(r.zx, r.zy);
        ctx.beginPath(); ctx.rect(0, 0, r.zw, r.zh); ctx.clip();
        r.draws = [];
      }
      const t = touch && r.fullscreen ? touch : null;
      const res = this.call('bench_step', r.now, r.fullscreen ? event : 0, r.fullscreen ? 1 : 0,
        t && t.x, t && t.y, t && t.startX, t && t.startY, t && t.slideX, t && t.slideY, t && t.tapCount);
      ctx.restore();
      if (r.kind === 'tool' && res) { this.left = true; this.stop(); this.changed(); }
    },

    start() {
      this.stop();
      this.timer = setInterval(() => { this.step(0); this.changed(); }, STEP_MS);
    },
    stop() { if (this.timer) clearInterval(this.timer); this.timer = null; },

    // Input. Each runs a step for the event; in manual mode one more
    // after it, like the Python harness, so the screen shows the result.
    input(e) {
      this.history.push(e);
      const r = this.radio;
      if (e.full !== undefined) {
        r.fullscreen = e.full; this.layout();
        return this.opts.manual && this.step(0);
      }
      const ev = e.key ? this.ev(e.key) : this.ev('EVT_TOUCH_' + e.touch);
      this.step(ev, e.t);
      if (this.opts.manual) this.step(0);
      this.changed();
    },
    ev(name) {
      const L = this.L;
      lua.lua_getglobal(L, to_luastring(name.startsWith('EVT_') ? name : 'EVT_VIRTUAL_' + name));
      const v = lua.lua_tointeger(L, -1);
      lua.lua_pop(L, 1);
      return v;
    },

    key(name, n = 1) { for (let i = 0; i < n; i++) this.input({ key: name }); },
    touch(kind, t) { this.input({ touch: kind, t }); },
    tap(x, y) {
      const t = { x, y, startX: x, startY: y, slideX: 0, slideY: 0, tapCount: 1 };
      this.touch('FIRST', t); this.touch('TAP', t);
    },
    // A finger from (x, y) moved by (dx, dy), in 12 px slides.
    drag(x, y, dx, dy) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 12));
      this.touch('FIRST', { x, y, startX: x, startY: y, slideX: 0, slideY: 0, tapCount: 0 });
      let px = x, py = y;
      for (let i = 1; i <= n; i++) {
        const nx = x + Math.round(dx * i / n), ny = y + Math.round(dy * i / n);
        this.touch('SLIDE', { x: nx, y: ny, startX: x, startY: y, slideX: nx - px, slideY: ny - py, tapCount: 0 });
        px = nx; py = ny;
      }
      this.touch('BREAK', { x: px, y: py, startX: x, startY: y, slideX: 0, slideY: 0, tapCount: 0 });
    },
    // Taps the middle of the last-drawn text that reads `label`: a popup
    // is drawn over the list, so the last one is on top.
    tapText(label) {
      const d = this.radio.draws.filter((d) => d.op === 'text' && d.text === label).pop();
      if (!d) throw new Error(`nothing reads "${label}"; on screen: ${this.texts().join(' | ')}`);
      this.tap(d.x + Math.round(d.w / 2) + this.radio.zx, d.y + Math.round(d.h / 2) + this.radio.zy);
    },
    wait(ms) { for (let i = 0; i < Math.round(ms / STEP_MS); i++) this.step(0); },
    fullscreen(on) { this.input({ full: !!on }); },

    texts() { return this.radio.draws.filter((d) => d.op === 'text').map((d) => d.text); },
    // The screen as text, one line per drawn string, top to bottom.
    dump() {
      return this.radio.draws.filter((d) => d.op === 'text')
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((d) => `${String(d.x).padStart(3)},${String(d.y).padStart(3)} ${d.w}x${d.h} ${d.color} ${JSON.stringify(d.text)}`)
        .join('\n');
    },
    state() {
      const r = this.radio;
      return { left: this.left, errors: r.errors.slice(), logs: r.logs.slice(), fullscreen: r.fullscreen };
    },
    png() { return this.radio.canvas.toDataURL('image/png'); },
  };

  window.KEYS = KEYS;
  window.bench = bench;
  window.makeRadio = (canvas) => { window.radio = bench.radio = new Radio(canvas); };
})();
