(() => {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const BLOOD_MULT = 2.38;
  const WOUND_SCALE = 1.8;
  const ZOMBIE_SPRITE = 218;

  /* ===================== AUDIO (safe wrapper) ===================== */
  const Sound = {
    sys: null,
    inited: false,
    init() {
      if (this.inited) return;
      this.inited = true;
      try { this.sys = new AudioSystem(); } catch (e) { this.sys = null; }
      this.resume();
    },
    resume() {
      try { if (this.sys && typeof this.sys.resume === 'function') this.sys.resume(); } catch (e) {}
    },
    play(name) {
      if (!this.sys) return;
      try {
        const fn = this.sys[name];
        if (typeof fn === 'function') fn.call(this.sys);
      } catch (e) { /* never break the game because of audio */ }
    }
  };

  /* ===================== IMAGES ===================== */
  const IMG = {};
  ['bg_sky', 'bg_buildings', 'bg_road', 'barricade', 'player', 'zombie', 'weapon_pistol', 'weapon_melee']
    .forEach((name) => {
      const im = new Image();
      im.ready = false;
      im.onload = () => { im.ready = true; };
      im.onerror = () => { im.ready = false; };
      im.src = 'assets/' + name + '.png';
      IMG[name] = im;
    });

  /* ===================== CANVAS / STATE ===================== */
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });

  const L = { W: 0, H: 0, dpr: 1 };

  const player = { x: 0, y: 0, h: 100, hp: 100, maxHp: 100, hurtCd: 0, facing: -1 };
  const barricade = { hp: 100, maxHp: 100 };

  const state = {
    mode: 'menu',
    scene: 'waves',
    wave: 1,
    cash: 0,
    ammo: 8,
    magSize: 8,
    reloading: false,
    reloadT: 0,
    autoReload: 0,
    weapon: 'pistol',
    breach: false,
    over: false,
    fireCd: 0,
    muzzleFlashTimer: 0,
    swingT: 0,
    swingDur: 0.34,
    swingHit: true,
    betweenWaves: false,
    waveDelay: 0,
    waveRemaining: 0,
    spawnTimer: 0,
    hurtFlash: 0,
    woodSfxCd: 0,
    wantFire: false,
    testRespawnT: 0
  };

  let zombies = [];
  let bullets = [];
  let parts = [];
  let decals = [];
  let corpses = [];
  let heads = [];
  let nextCorpseId = 1;

  let aimAngle = Math.PI;
  let toastTimer = 0;
  let groanTimer = 5;
  let stepTimer = 0;
  let zombieStepTimer = 0;

  const keys = Object.create(null);
  const mouse = { x: 0, y: 0, active: false, down: false };
  const stickMove = { nx: 0, ny: 0, mag: 0 };
  const stickAim = { nx: 0, ny: 0, mag: 0 };

  const ui = {
    root: document.getElementById('ui'),
    wave: document.getElementById('wave'),
    waveLbl: document.getElementById('waveLbl'),
    cash: document.getElementById('cash'),
    ammo: document.getElementById('ammo'),
    reloadBtn: document.getElementById('reloadBtn'),
    swapBtn: document.getElementById('swapBtn'),
    fsBtn: document.getElementById('fsBtn'),
    menuBtn: document.getElementById('menuBtn'),
    menu: document.getElementById('menu'),
    menuWaves: document.getElementById('menuWaves'),
    menuRoom: document.getElementById('menuRoom'),
    menuFs: document.getElementById('menuFs'),
    goMenuBtn: document.getElementById('goMenuBtn'),
    toast: document.getElementById('toast'),
    gameOver: document.getElementById('gameOver'),
    finalWave: document.getElementById('finalWave')
  };
  const uiCache = {};

  /* ===================== LAYOUT ===================== */
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(320, window.innerWidth || 320);
    const H = Math.max(240, window.innerHeight || 240);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    L.W = W;
    L.H = H;
    L.dpr = dpr;

    // Road / walk zones
    L.roadTop = H * 0.66;
    L.walkTop = H * 0.68;
    L.walkBottom = H * 0.95;

    // Barricade geometry
    L.barX = W * 0.68;
    L.barTop = H * 0.64;
    L.barBottom = H * 0.97;
    L.barH = L.barBottom - L.barTop;
    L.barW = L.barH * (64 / 218);

    // Player bounds (waves)
    L.playerH = H * 0.22;
    L.zombieH = H * 0.22;
    L.playerMinX = W * 0.74;
    L.playerMaxX = W * 0.94;

    // Test room geometry
    L.roomLeft = W * 0.10;
    L.roomRight = W * 0.90;
    L.roomTop = H * 0.12;
    L.roomBottom = H * 0.92;
    L.roomFloorTop = H * 0.50;
    const testHalf = L.playerH * 0.5;
    L.testMinX = L.roomLeft + testHalf + W * 0.012;
    L.testMaxX = L.roomRight - testHalf - W * 0.012;
    L.testWalkTop = H * 0.57;
    L.testWalkBottom = H * 0.88;
    L.testX = Math.max(W * 0.30, L.roomLeft + L.zombieH * 0.5 + W * 0.02);
    L.testY = H * 0.66;
    L.testSpawnX = W * 0.68;
    L.testSpawnY = H * 0.78;

    player.h = L.playerH;
    if (state.scene === 'test') {
      player.x = clamp(player.x || L.testSpawnX, L.testMinX, L.testMaxX);
      player.y = clamp(player.y || L.testSpawnY, L.testWalkTop, L.testWalkBottom);
    } else {
      const intact = barricade.hp > 0;
      const minX = intact ? L.playerMinX : player.h * 0.5;
      const maxX = intact ? L.playerMaxX : W - player.h * 0.5;
      player.x = clamp(player.x || W * 0.78, minX, maxX);
      player.y = clamp(player.y || H * 0.82, L.walkTop, L.walkBottom);
    }

    for (const z of zombies) {
      z.h = L.zombieH;
      if (z.dummy) {
        z.x = L.testX;
        z.y = L.testY;
        z.lane = L.testY;
      } else {
        z.y = clamp(z.y, L.walkTop, L.walkBottom);
        z.lane = clamp(z.lane, L.walkTop, L.walkBottom);
      }
    }
  }

  /* ===================== HELPERS / HUD ===================== */
  function showToast(msg) {
    if (!ui.toast) return;
    ui.toast.textContent = msg;
    ui.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1600);
  }

  function updateHUD() {
    const test = state.mode === 'test';
    const wave = test ? 'TEST' : String(state.wave);
    if (uiCache.wave !== wave) {
      ui.wave.textContent = wave;
      uiCache.wave = wave;
    }
    const waveLbl = test ? 'MODE' : 'WAVE';
    if (uiCache.waveLbl !== waveLbl) {
      ui.waveLbl.textContent = waveLbl;
      uiCache.waveLbl = waveLbl;
    }
    const cash = '$' + state.cash;
    if (uiCache.cash !== cash) {
      ui.cash.textContent = cash;
      uiCache.cash = cash;
    }
    const ammo = state.ammo + ' / ∞';
    if (uiCache.ammo !== ammo) {
      ui.ammo.textContent = ammo;
      uiCache.ammo = ammo;
    }
    const busy = state.reloading;
    if (uiCache.busy !== busy) {
      ui.reloadBtn.classList.toggle('busy', busy);
      ui.reloadBtn.textContent = busy ? '...' : 'RELOAD';
      uiCache.busy = busy;
    }
    const off = state.reloading || state.weapon !== 'pistol' || state.ammo >= state.magSize;
    if (uiCache.off !== off) {
      ui.reloadBtn.classList.toggle('off', off);
      uiCache.off = off;
    }
  }

  function zombieBox(z) {
    const h = z.h;
    return {
      x: z.x - h * 0.234,
      y: z.y - h * 0.94,
      w: h * 0.468,
      h: h * 0.816
    };
  }

  /* ===================== MODES / MAIN MENU ===================== */
  function showMenu() {
    state.mode = 'menu';
    state.over = false;
    state.hurtFlash = 0;

    stickMove.nx = 0;
    stickMove.ny = 0;
    stickMove.mag = 0;
    stickAim.nx = 0;
    stickAim.ny = 0;
    stickAim.mag = 0;
    mouse.down = false;
    for (const k in keys) keys[k] = false;

    ui.gameOver.classList.remove('show');
    ui.toast.classList.remove('show');
    ui.menu.classList.add('show');
    ui.root.classList.add('in-menu');
  }

  function hideMenu() {
    ui.menu.classList.remove('show');
    ui.root.classList.remove('in-menu');
    ui.gameOver.classList.remove('show');
  }

  function startWaves() {
    Sound.init();
    Sound.resume();
    hideMenu();
    resetGame();
    Sound.play('playPurchase');
  }

  function spawnTestDummy() {
    const h = L.H * 0.22;
    zombies.push({
      x: L.testX,
      y: L.testY,
      lane: L.testY,
      offset: 0,
      h: h,
      hp: 90,
      maxHp: 90,
      speed: 0,
      atkCd: 999,
      knock: 0,
      stagger: 0,
      hitFlash: 0,
      walkT: 0,
      stunTimer: 0,
      dead: false,
      dummy: true,
      wounds: []
    });
  }

  function resetTestRoom() {
    state.mode = 'test';
    state.scene = 'test';
    state.wave = 1;
    state.cash = 0;
    state.ammo = 8;
    state.reloading = false;
    state.reloadT = 0;
    state.autoReload = 0;
    state.weapon = 'pistol';
    state.breach = false;
    state.over = false;
    state.fireCd = 0;
    state.muzzleFlashTimer = 0;
    state.swingT = 0;
    state.swingHit = true;
    state.betweenWaves = false;
    state.waveDelay = 0;
    state.waveRemaining = 0;
    state.spawnTimer = 0;
    state.hurtFlash = 0;
    state.woodSfxCd = 0;
    state.wantFire = false;
    state.testRespawnT = 0;

    barricade.hp = barricade.maxHp = 100;

    zombies = [];
    bullets = [];
    parts = [];
    decals = [];
    corpses = [];
    heads = [];

    player.hp = player.maxHp = 100;
    player.hurtCd = 0;
    player.h = L.playerH;
    player.x = clamp(L.testSpawnX, L.testMinX, L.testMaxX);
    player.y = clamp(L.testSpawnY, L.testWalkTop, L.testWalkBottom);
    player.facing = -1;
    aimAngle = Math.PI;
    groanTimer = 4;

    ui.gameOver.classList.remove('show');
    ui.toast.classList.remove('show');
    uiCache.wave = null;
    uiCache.cash = null;
    uiCache.ammo = null;
    uiCache.busy = null;
    uiCache.off = null;

    spawnTestDummy();
    updateHUD();
    showToast('TEST ROOM');
  }

  function startTestRoom() {
    Sound.init();
    Sound.resume();
    hideMenu();
    resetTestRoom();
    Sound.play('playPurchase');
  }

  function restartCurrent() {
    if (state.mode === 'test') resetTestRoom();
    else if (state.mode === 'waves') resetGame();
  }

  /* ===================== GAME FLOW ===================== */
  function resetGame() {
    state.mode = 'waves';
    state.scene = 'waves';
    state.wave = 1;
    state.cash = 0;
    state.ammo = 8;
    state.reloading = false;
    state.reloadT = 0;
    state.autoReload = 0;
    state.weapon = 'pistol';
    state.breach = false;
    state.over = false;
    state.fireCd = 0;
    state.muzzleFlashTimer = 0;
    state.swingT = 0;
    state.swingHit = true;
    state.betweenWaves = false;
    state.waveDelay = 0;
    state.waveRemaining = 0;
    state.spawnTimer = 0;
    state.hurtFlash = 0;
    state.woodSfxCd = 0;
    state.wantFire = false;
    state.testRespawnT = 0;

    barricade.hp = barricade.maxHp = 100;

    zombies = [];
    bullets = [];
    parts = [];
    decals = [];
    corpses = [];
    heads = [];

    player.hp = player.maxHp = 100;
    player.hurtCd = 0;
    player.h = L.playerH;
    player.x = L.W * 0.78;
    player.y = L.H * 0.82;
    player.facing = -1;
    aimAngle = Math.PI;
    groanTimer = 4;

    ui.gameOver.classList.remove('show');
    ui.toast.classList.remove('show');
    uiCache.wave = null;
    uiCache.cash = null;
    uiCache.ammo = null;
    uiCache.busy = null;
    uiCache.off = null;
    updateHUD();
    startWave();
  }

  function startWave() {
    state.waveRemaining = Math.min(3 + state.wave, 12);
    state.betweenWaves = false;
    state.waveDelay = 0;
    spawnWaveBatch();
    showToast('WAVE ' + state.wave);
    Sound.play('playWaveStart');
    Sound.play('playZombieGroan');
  }

  function spawnWaveBatch() {
    if (state.waveRemaining <= 0) return;
    const canDouble = state.waveRemaining >= 2;
    const group = canDouble && Math.random() < 0.5 ? 2 : 1;
    for (let i = 0; i < group; i++) {
      spawnZombie(-40, rnd(L.walkTop, L.walkBottom));
      state.waveRemaining--;
    }
    state.spawnTimer = rnd(1.8, 3.2);
    Sound.play('playZombieGroan');
  }

  function spawnZombie(x, y) {
    const h = L.H * 0.22;
    const centerY = (L.walkTop + L.walkBottom) * 0.5;
    zombies.push({
      x: x,
      y: y,
      lane: y,
      offset: y - centerY,
      h: h,
      hp: 90,
      maxHp: 90,
      speed: L.H * rnd(0.115, 0.15),
      atkCd: rnd(0.4, 0.9),
      knock: 0,
      stagger: 0,
      hitFlash: 0,
      walkT: Math.random() * 6.28,
      stunTimer: 0,
      dead: false,
      wounds: []
    });
  }

  /* ===================== WEAPONS ===================== */
  function startReload() {
    if (state.mode === 'menu' || state.over || state.reloading || state.weapon !== 'pistol' || state.ammo >= state.magSize) return;
    state.reloading = true;
    state.reloadT = 0.9;
    state.autoReload = 0;
    Sound.play('playReload');
    updateHUD();
  }

  function swapWeapon() {
    if (state.mode === 'menu' || state.over) return;
    state.weapon = state.weapon === 'pistol' ? 'melee' : 'pistol';
    state.reloading = false;
    state.fireCd = Math.max(state.fireCd, 0.12);
    Sound.play('playWeaponSwap');
    showToast(state.weapon === 'pistol' ? 'PISTOL' : 'BAT');
    updateHUD();
  }

  function pistolMuzzle() {
    const gx = player.x - 10;
    const gy = player.y - player.h * 0.55;
    const gunWidth = player.h * 0.85;
    const gunHeight = gunWidth;

    // weapon_pistol.png points LEFT (negative local X). The muzzle sits at
    // (-0.48 * gunWidth, -0.12 * gunHeight) from the pistol pivot. When aiming
    // right the sprite is reflected with scaleY = -1, which flips local Y.
    const localX = -gunWidth * 0.48;
    const flipY = Math.cos(aimAngle) >= 0 ? -1 : 1;
    const localY = -gunHeight * 0.12 * flipY;

    const rot = aimAngle - Math.PI;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return {
      x: gx + cos * localX - sin * localY,
      y: gy + sin * localX + cos * localY
    };
  }

  function pistolFire() {
    if (state.ammo <= 0) {
      Sound.play('playEmptyClick');
      state.fireCd = 0.3;
      state.autoReload = 0.25;
      return;
    }
    state.ammo--;
    state.fireCd = 0.35;

    const muzzle = pistolMuzzle();
    const speed = L.H * 2.7;
    bullets.push({
      x: muzzle.x,
      y: muzzle.y,
      px: muzzle.x,
      py: muzzle.y,
      vx: Math.cos(aimAngle) * speed,
      vy: Math.sin(aimAngle) * speed,
      life: 0.9,
      dmg: 22
    });
    state.muzzleFlashTimer = 0.06;

    Sound.play('playGunshot');
    if (Math.random() < 0.55) Sound.play('playShellCasing');
    if (state.ammo <= 0) state.autoReload = 0.35;
    updateHUD();
  }

  function swing() {
    if (state.swingT > 0) return;
    state.swingDur = 0.34;
    state.swingT = state.swingDur;
    state.swingHit = false;
    state.fireCd = 0.55;
  }

  /* ===================== DAMAGE / EFFECTS ===================== */
  function addDecal(x, y, big) {
    const n = Math.max(1, Math.round((big ? 3 : 1) * BLOOD_MULT));
    const test = state.mode === 'test';
    const yMin = test ? L.roomFloorTop + 6 : L.roadTop + 4;
    const yMax = test ? L.roomBottom - 4 : L.H - 4;
    for (let i = 0; i < n; i++) {
      const d = {
        x: x + rnd(-L.W * 0.03, L.W * 0.03),
        y: clamp(y - rnd(0, L.H * 0.03), yMin, yMax),
        rx: L.H * rnd(0.012, 0.03),
        ry: L.H * rnd(0.005, 0.014),
        a: rnd(0.2, 0.42)
      };
      if (test) d.life = 2.5;
      decals.push(d);
    }
    // Wave blood stays on the road forever; only the test room fades it.
    if (state.mode === 'test' && decals.length > 60) decals.splice(0, decals.length - 60);
  }

  function spawnBlood(x, y, count, dirX, dirY) {
    const base = Math.atan2(dirY || 0, dirX || -1);
    const droplets = Math.max(1, Math.round(count * BLOOD_MULT));
    for (let i = 0; i < droplets; i++) {
      const a = base + rnd(-0.9, 0.9);
      const sp = L.H * rnd(0.15, 0.7);
      parts.push({
        x: x + rnd(-6, 6),
        y: y + rnd(-6, 6),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - L.H * 0.22,
        r: L.H * rnd(0.004, 0.009),
        life: rnd(0.5, 1.1),
        maxLife: 1.1,
        color: Math.random() < 0.5 ? '#8e1010' : (Math.random() < 0.5 ? '#a51616' : '#6e0d0d')
      });
    }
    if (parts.length > 220) parts.splice(0, parts.length - 220);
  }

  function addZombieWound(z, headshot, hitX, hitY) {
    if (!z.wounds) z.wounds = [];
    const baseNx = typeof hitX === 'number'
      ? hitX
      : (headshot ? rnd(0.36, 0.64) : rnd(0.24, 0.76));
    const baseNy = typeof hitY === 'number'
      ? hitY
      : (headshot ? rnd(0.15, 0.27) : rnd(0.18, 0.78));
    const count = 4 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      z.wounds.push({
        nx: clamp(baseNx + rnd(-0.05, 0.05), 0.14, 0.86),
        ny: clamp(baseNy + rnd(-0.06, 0.06), 0.07, 0.90),
        rx: rnd(0.015, 0.042) * WOUND_SCALE,
        ry: rnd(0.010, 0.028) * WOUND_SCALE,
        rot: rnd(0, Math.PI),
        a: rnd(0.5, 0.85)
      });
    }
    // Keep the effect cheap even for a long-surviving enemy.
    if (z.wounds.length > 60) z.wounds.splice(0, z.wounds.length - 60);
  }

  // Convert wounds stored in full-sprite coordinates (218x218) to the
  // coordinates of a sprite crop (severed head or headless body).
  function remapWounds(wounds, sx, sy, sw, sh) {
    const out = [];
    if (!wounds) return out;
    for (const wd of wounds) {
      const x = (wd.nx * ZOMBIE_SPRITE - sx) / sw;
      const y = (wd.ny * ZOMBIE_SPRITE - sy) / sh;
      if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) continue;
      out.push({
        nx: clamp(x, 0, 1),
        ny: clamp(y, 0, 1),
        rx: wd.rx * (ZOMBIE_SPRITE / sw),
        ry: wd.ry * (ZOMBIE_SPRITE / sh),
        rot: wd.rot,
        a: wd.a
      });
    }
    return out;
  }

  function spawnWood(x, y, count) {
    for (let i = 0; i < count; i++) {
      parts.push({
        x: x + rnd(-8, 8),
        y: y + rnd(-L.H * 0.05, L.H * 0.05),
        vx: rnd(-1, 1) * L.H * 0.5,
        vy: rnd(-1.4, -0.3) * L.H,
        r: L.H * rnd(0.005, 0.01),
        life: rnd(0.5, 0.95),
        maxLife: 0.95,
        color: Math.random() < 0.5 ? '#6e4523' : '#8a5a2c'
      });
    }
    if (parts.length > 220) parts.splice(0, parts.length - 220);
  }

  function spawnHeadPiece(z, corpse) {
    const test = state.mode === 'test';
    heads.push({
      x: z.x,
      y: z.y - z.h * 0.94,
      vx: rnd(-1, 1) * L.H * 0.35 - L.H * 0.2,
      vy: -L.H * rnd(0.55, 0.9),
      rot: 0,
      vr: rnd(-9, 9),
      // Waves: the head belongs to its corpse and is removed with it.
      life: test ? 2.5 : Infinity,
      fadeAll: test,
      alpha: 1,
      fading: false,
      groundY: z.y,
      corpseId: corpse ? corpse.id : null,
      w: z.h * 0.468,
      hh: z.h * 0.204,
      wounds: remapWounds(z.wounds, 59, 27, 102, 44.5)
    });
    if (test && heads.length > 20) heads.shift();
  }

  function spawnCorpse(z, headless) {
    const test = state.mode === 'test';
    const corpse = {
      id: nextCorpseId++,
      x: z.x,
      y: z.y,
      h: z.h,
      headless: headless,
      rot: 0,
      target: (Math.random() < 0.5 ? -1 : 1) * rnd(1.1, 1.45),
      life: test ? 2.5 : Infinity,
      fadeAll: test,
      alpha: 1,
      fading: false,
      fadeT: 1.5,
      wounds: headless
        ? remapWounds(z.wounds, 59, 71, 102, 134)
        : (z.wounds ? z.wounds.map((wd) => Object.assign({}, wd)) : [])
    };
    corpses.push(corpse);
    return corpse;
  }

  function killZombie(z, headshot) {
    if (z.dead) return;
    z.dead = true;
    state.cash += headshot ? 30 : 15;
    if (state.mode === 'test') state.testRespawnT = 3;
  }

  function damageZombie(z, dmg, head, vx, vy, hitX, hitY) {
    if (z.dead) return;
    z.hp -= dmg;
    z.hitFlash = 1;
    addZombieWound(z, head, hitX, hitY);

    if (head) {
      spawnBlood(z.x, z.y - z.h * 0.85, 20, vx, vy);
      const corpse = spawnCorpse(z, true);
      spawnHeadPiece(z, corpse);
      addDecal(z.x, z.y, true);
      killZombie(z, true);
      Sound.play('playBulletHeadshot');
    } else {
      spawnBlood(z.x, z.y - z.h * 0.55, 9, vx, vy);
      Sound.play('playBulletFlesh');
      if (z.hp <= 0) {
        spawnCorpse(z, false);
        addDecal(z.x, z.y, false);
        killZombie(z, false);
        Sound.play('playZombieDeath');
      }
    }
  }

  function meleeAimsHead(z) {
    // Right stick pulled above the centre counts as a head swing.
    if (stickAim.mag > 0.12 && stickAim.ny < -0.2) return true;
    const gx = player.x - 10;
    const gy = player.y - player.h * 0.55;
    const cos = Math.cos(aimAngle);
    if (Math.abs(cos) < 0.12) return Math.sin(aimAngle) < 0;
    const t = (z.x - gx) / cos;
    if (t <= 0) return false;
    const yAt = gy + Math.sin(aimAngle) * t;
    // The zombie sprite is drawn h tall; its top 30% is the head zone.
    return yAt <= z.y - z.h * 0.70;
  }

  function meleeHit() {
    const reachX = L.W * 0.16;
    const reachY = L.H * 0.18;
    const dir = player.facing;
    const targets = [];
    for (const z of zombies) {
      if (z.dead) continue;
      const dx = z.x - player.x;
      const dy = z.y - player.y;
      const forwardDx = dx * dir;
      if (forwardDx > 0 && forwardDx < reachX && Math.abs(dy) < reachY) {
        targets.push({ z: z, dist: dx * dx + dy * dy });
      }
    }
    targets.sort((a, b) => a.dist - b.dist);
    const count = Math.min(2, targets.length);
    for (let i = 0; i < count; i++) {
      const z = targets[i].z;
      const maxHp = z.maxHp || 90;
      const head = meleeAimsHead(z);
      z.hp -= head ? maxHp * 0.55 : maxHp / 5.5;
      z.hitFlash = 1;
      addZombieWound(z, head);
      z.knock = L.W * 0.64 * dir;
      z.stunTimer = 0.6;
      spawnBlood(z.x, z.y - z.h * (head ? 0.85 : 0.55), 10, dir, 0);
      if (head) Sound.play('playBulletHeadshot');
      else Sound.play('playFleshHit');
      if (z.hp <= 0) {
        if (head) {
          const corpse = spawnCorpse(z, true);
          spawnHeadPiece(z, corpse);
          addDecal(z.x, z.y, true);
          killZombie(z, true);
        } else {
          spawnCorpse(z, false);
          addDecal(z.x, z.y, false);
          killZombie(z, false);
        }
        Sound.play('playZombieDeath');
      }
    }
  }

  function damageBarricade(z) {
    barricade.hp = Math.max(0, barricade.hp - 5);
    spawnWood(L.barX - L.barW * 0.5, z.y - z.h * 0.35, 5);
    if (state.woodSfxCd <= 0) {
      state.woodSfxCd = 0.2;
      Sound.play('playWoodHit');
    }
    if (barricade.hp <= 0 && !state.breach) breachBarricade();
  }

  function breachBarricade() {
    state.breach = true;
    state.weapon = 'melee';
    state.reloading = false;
    state.autoReload = 0;
    spawnWood(L.barX, L.barBottom - L.barH * 0.5, 26);
    spawnWood(L.barX, L.barTop + L.barH * 0.25, 18);
    Sound.play('playBarricadeBreak');
    showToast('BARRICADE DOWN • BAT EQUIPPED');
    updateHUD();
  }

  function hurtPlayer(dmg, z) {
    if (player.hurtCd > 0 || state.over) return;
    player.hurtCd = 0.4;
    player.hp = Math.max(0, player.hp - dmg);
    state.hurtFlash = 1;
    spawnBlood(player.x, player.y - player.h * 0.5, 9, -1, 0);
    Sound.play('playFleshHit');
    if (player.hp <= 0) gameOver();
  }

  function gameOver() {
    if (state.over) return;
    state.over = true;
    ui.finalWave.textContent = String(state.wave);
    ui.gameOver.classList.add('show');
    Sound.play('playZombieDeath');
  }

  /* ===================== INPUT ===================== */
  function bindStick(el, obj) {
    const knob = el.querySelector('.knob');
    let pid = null;

    function apply(e) {
      let dx = e.clientX - obj.cx;
      let dy = e.clientY - obj.cy;
      const d = Math.hypot(dx, dy);
      if (d < 0.75) {
        obj.nx = 0;
        obj.ny = 0;
        obj.mag = 0;
        knob.style.transform = 'translate(-50%,-50%)';
        return;
      }
      obj.nx = dx / d;
      obj.ny = dy / d;
      obj.mag = Math.min(1, d / obj.R);
      const lim = Math.min(d, obj.R);
      const ox = (dx / d) * lim;
      const oy = (dy / d) * lim;
      knob.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
    }

    function reset() {
      obj.nx = 0;
      obj.ny = 0;
      obj.mag = 0;
      knob.style.transform = 'translate(-50%,-50%)';
    }

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pid !== null) return;
      Sound.init();
      Sound.resume();
      pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) {}
      const r = el.getBoundingClientRect();
      obj.cx = r.left + r.width / 2;
      obj.cy = r.top + r.height / 2;
      obj.R = Math.max(24, r.width / 2 - knob.offsetWidth / 2 - 4);
      apply(e);
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      e.preventDefault();
      apply(e);
    });

    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      reset();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === pid) { pid = null; reset(); }
    });
  }

  bindStick(document.getElementById('moveStick'), stickMove);
  bindStick(document.getElementById('aimStick'), stickAim);

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    Sound.init();
    Sound.resume();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) !== -1) {
      e.preventDefault();
    }
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyQ' || e.code === 'KeyE') swapWeapon();
    if (e.code === 'Escape' && state.mode !== 'menu') showMenu();
    if (state.over && (e.code === 'Enter' || e.code === 'Space')) restartCurrent();
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    mouse.down = false;
  });

  canvas.addEventListener('pointerdown', (e) => {
    Sound.init();
    Sound.resume();
    if (e.pointerType === 'mouse') {
      mouse.active = true;
      mouse.down = true;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      mouse.active = true;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') mouse.down = false;
  });

  document.addEventListener('contextmenu', (e) => e.preventDefault());

  ui.reloadBtn.addEventListener('click', (e) => { e.stopPropagation(); startReload(); });
  ui.swapBtn.addEventListener('click', (e) => { e.stopPropagation(); swapWeapon(); });

  document.getElementById('restartBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    restartCurrent();
  });

  ui.menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showMenu();
  });

  ui.goMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showMenu();
  });

  ui.menuWaves.addEventListener('click', (e) => {
    e.stopPropagation();
    startWaves();
  });

  ui.menuRoom.addEventListener('click', (e) => {
    e.stopPropagation();
    startTestRoom();
  });

  ui.menuFs.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  function openStudioTelegram(e) {
    if (e) e.preventDefault();
    const url = 'https://t.me/gruzal_games';
    try {
      const win = window.open(url, '_blank');
      if (win) win.opener = null;
      else window.location.href = url;
    } catch (err) {
      window.location.href = url;
    }
  }

  const studioLink = document.getElementById('studioLink');
  if (studioLink) {
    studioLink.addEventListener('click', (e) => {
      e.stopPropagation();
      openStudioTelegram(e);
    });
  }

  let fsBusy = false;
  async function toggleFullscreen() {
    if (fsBusy) return;
    fsBusy = true;
    Sound.init();
    Sound.resume();
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        }
        try {
          if (screen.orientation && screen.orientation.lock) {
            await screen.orientation.lock('landscape');
          }
        } catch (err) {}
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (err) {}
    fsBusy = false;
    setTimeout(resize, 120);
    setTimeout(resize, 450);
  }

  ui.fsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  document.addEventListener('fullscreenchange', () => {
    ui.fsBtn.classList.toggle('on', !!document.fullscreenElement);
    setTimeout(resize, 150);
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => {
    setTimeout(resize, 150);
    setTimeout(resize, 500);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) last = performance.now();
  });

  /* ===================== UPDATE ===================== */
  function updateMovement(dt) {
    let mx = 0;
    let my = 0;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    if (keys.KeyW || keys.ArrowUp) my -= 1;
    if (keys.KeyS || keys.ArrowDown) my += 1;

    mx += stickMove.nx * stickMove.mag;
    my += stickMove.ny * stickMove.mag;

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }

    // Aim stick has priority. Otherwise horizontal walking turns the player.
    if (stickAim.mag <= 0.12 && Math.abs(mx) > 0.15) {
      player.facing = mx >= 0 ? 1 : -1;
    }

    const speed = L.H * 0.42;
    const test = state.mode === 'test';
    const intact = barricade.hp > 0;

    // If the barricade was repaired/restored while the player was out on the
    // open road, put them back on the shelter side and lock the limit again.
    if (!test && intact && (state.breach || player.x < L.playerMinX)) {
      state.breach = false;
      if (player.x < L.playerMinX) {
        player.x = L.W * 0.78;
        player.y = clamp(L.H * 0.82, L.walkTop, L.walkBottom);
      }
    }

    let minX;
    let maxX;
    let minY;
    let maxY;
    if (test) {
      minX = L.testMinX;
      maxX = L.testMaxX;
      minY = L.testWalkTop;
      maxY = L.testWalkBottom;
    } else if (intact) {
      // Intact barricade: stay in the shelter zone to its right.
      minX = L.playerMinX;
      maxX = L.playerMaxX;
      minY = L.walkTop;
      maxY = L.walkBottom;
    } else {
      // Broken barricade: the whole road width is walkable.
      minX = player.h * 0.5;
      maxX = L.W - player.h * 0.5;
      minY = L.walkTop;
      maxY = L.walkBottom;
    }
    player.x = clamp(player.x + mx * speed * dt, minX, maxX);
    player.y = clamp(player.y + my * speed * dt, minY, maxY);

    // Quiet boot steps roughly every 0.32 s while walking.
    if (len > 0.12) {
      stepTimer -= dt;
      if (stepTimer <= 0) {
        stepTimer = 0.32;
        Sound.play('playFootstep');
      }
    } else {
      stepTimer = 0;
    }
  }

  function updateAim() {
    const gx = player.x - 10;
    const gy = player.y - player.h * 0.55;

    const aimActive = stickAim.mag > 0.12;
    if (aimActive) {
      aimAngle = Math.atan2(stickAim.ny, stickAim.nx);
      player.facing = stickAim.nx >= 0 ? 1 : -1;
    } else if (mouse.active) {
      aimAngle = Math.atan2(mouse.y - gy, mouse.x - gx);
    } else {
      aimAngle = player.facing > 0 ? 0 : Math.PI;
    }

    state.wantFire = stickAim.mag >= 0.96;
  }

  function updateWeapon(dt) {
    if (state.reloading) {
      state.reloadT -= dt;
      if (state.reloadT <= 0) {
        state.reloading = false;
        state.ammo = state.magSize;
        Sound.play('playPurchase');
        updateHUD();
      }
    }

    if (state.autoReload > 0) {
      state.autoReload -= dt;
      if (state.autoReload <= 0) startReload();
    }

    if (state.swingT > 0) {
      state.swingT = Math.max(0, state.swingT - dt);
      const progress = 1 - state.swingT / state.swingDur;
      if (!state.swingHit && progress >= 0.4) {
        state.swingHit = true;
        meleeHit();
      }
    }

    const trigger = state.wantFire || (mouse.active && mouse.down);
    if (trigger && state.fireCd <= 0 && !state.reloading) {
      if (state.weapon === 'pistol') pistolFire();
      else swing();
    }
  }

  function updateZombies(dt) {
    const face = L.barX - L.barW * 0.5;
    const stopX = face - L.zombieH * 0.234 - 2;

    for (const z of zombies) {
      if (z.dead) continue;

      z.hitFlash = Math.max(0, z.hitFlash - dt * 7);
      z.moved = false;

      // stationary test dummy: never moves, never attacks
      if (z.dummy) continue;

      z.walkT += dt * 7;

      if (z.stunTimer > 0) {
        // Stunned by the bat: drift with the (small) knockback, no advance
        // and no attacks, just a slow wobble in place.
        z.stunTimer = Math.max(0, z.stunTimer - dt);
        z.x += z.knock * dt;
        z.knock *= Math.exp(-8 * dt);
        z.x = clamp(z.x, -L.W * 0.06, L.W * 0.99);
        z.walkT += dt * 2.2;
        continue;
      }

      if (z.stagger > 0) {
        z.stagger -= dt;
        z.x += z.knock * dt;
        z.knock *= Math.exp(-8 * dt);
        z.x = clamp(z.x, -L.W * 0.06, L.W * 0.99);
        continue;
      }

      if (!state.breach && barricade.hp > 0) {
        if (z.x < stopX) {
          z.x = Math.min(stopX, z.x + z.speed * dt);
          z.y += (z.lane - z.y) * Math.min(1, dt * 2.5);
          z.moved = true;
        } else {
          z.atkCd -= dt;
          if (z.atkCd <= 0) {
            z.atkCd = 0.95 + Math.random() * 0.35;
            damageBarricade(z);
          }
        }
      } else {
        const targetX = player.x - player.h * 0.32;
        const targetY = clamp(player.y + z.offset * 0.9, L.walkTop, L.walkBottom);
        const dxp = targetX - z.x;
        const dyp = targetY - z.y;
        const d = Math.hypot(dxp, dyp);

        if (d > 4) {
          const sp = z.speed * 1.22;
          z.x += (dxp / d) * sp * dt;
          z.y += (dyp / d) * sp * dt * 0.7;
          z.y = clamp(z.y, L.walkTop, L.walkBottom);
          z.moved = true;
        } else {
          z.atkCd -= dt;
          if (z.atkCd <= 0) {
            z.atkCd = 0.9 + Math.random() * 0.3;
            hurtPlayer(7, z);
          }
        }
      }

      z.x = clamp(z.x, -L.W * 0.06, L.W * 0.99);
    }
  }

  function updateBullets(dt) {
    const steps = 8;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.px = b.x;
      b.py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      let hit = false;
      for (let s = 1; s <= steps && !hit; s++) {
        const t = s / steps;
        const px = b.px + (b.x - b.px) * t;
        const py = b.py + (b.y - b.py) * t;

        if (px < -40 || px > L.W + 40 || py < -60 || py > L.H + 60) {
          hit = true;
          break;
        }

        for (let j = 0; j < zombies.length; j++) {
          const z = zombies[j];
          if (z.dead) continue;
          const box = zombieBox(z);
          if (px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h) {
            const headLine = box.y + box.h * 0.25;
            let head = py <= headLine;
            // More intuitive: if the shot's line passes through the head at the
            // zombie's center line, count it as a headshot.
            if (!head && Math.abs(b.vx) > 1) {
              const yAtCenter = b.py + (b.vy / b.vx) * (z.x - b.px);
              if (yAtCenter >= box.y && yAtCenter <= headLine) head = true;
            }
            // Weak in the body, but the head crit keeps the old lethal power.
            const hitX = (px - (z.x - z.h / 2)) / z.h;
            const hitY = (py - (z.y - z.h)) / z.h;
            damageZombie(z, head ? b.dmg * 45 : b.dmg, head, b.vx, b.vy, hitX, hitY);
            hit = true;
            break;
          }
        }
      }

      if (hit || b.life <= 0 || b.x < -60 || b.x > L.W + 60) bullets.splice(i, 1);
    }

    if (bullets.length > 30) bullets.splice(0, bullets.length - 30);
  }

  function updateEffects(dt) {
    for (const p of parts) {
      p.life -= dt;
      p.vy += L.H * 2.0 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i].life <= 0 || parts[i].y > L.H + 80) parts.splice(i, 1);
    }

    const test = state.mode === 'test';

    // In "Waves" bodies and their heads never expire by time. Only when the
    // dead body count is above 7 does the single oldest body start fading.
    if (!test) {
      const deadCount = corpses.length;
      if (deadCount > 7) {
        let alreadyFading = false;
        for (const c of corpses) {
          if (c.fading) { alreadyFading = true; break; }
        }
        if (!alreadyFading) {
          const oldest = corpses[0];
          if (oldest) {
            oldest.fading = true;
            oldest.fadeT = 1.5;
            for (const hd of heads) {
              if (hd.corpseId === oldest.id) hd.fading = true;
            }
          }
        }
      }
    }

    for (const c of corpses) {
      c.rot += (c.target - c.rot) * Math.min(1, dt * 9);
      if (test) {
        c.life -= dt;
      } else if (c.fading) {
        c.fadeT -= dt;
        c.alpha = clamp(c.fadeT / 1.5, 0, 1);
        for (const hd of heads) {
          if (hd.corpseId === c.id) {
            hd.fading = true;
            hd.alpha = c.alpha;
          }
        }
      } else {
        c.alpha = 1;
        for (const hd of heads) {
          if (hd.corpseId === c.id) hd.alpha = 1;
        }
      }
    }
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i];
      if ((test && c.life <= 0) || (!test && c.fading && c.fadeT <= 0)) {
        if (!test) {
          for (let j = heads.length - 1; j >= 0; j--) {
            if (heads[j].corpseId === c.id) heads.splice(j, 1);
          }
        }
        corpses.splice(i, 1);
      }
    }

    // Severed heads: gravity only while above their zombie's ground line.
    // Once they reach it they are locked to the road (vy=0, sliding friction).
    for (const hd of heads) {
      if (test) hd.life -= dt;

      if (hd.y < hd.groundY) hd.vy += L.H * 2.4 * dt;
      hd.x += hd.vx * dt;
      hd.y += hd.vy * dt;
      hd.rot += hd.vr * dt;

      if (hd.y >= hd.groundY) {
        hd.y = hd.groundY;
        hd.vy = 0;
        hd.vx *= 0.85;
        hd.vr *= 0.85;
      }

      const halfW = hd.w * 0.5;
      if (hd.x < halfW) {
        hd.x = halfW;
        hd.vx = Math.abs(hd.vx) * 0.35;
      } else if (hd.x > L.W - halfW) {
        hd.x = L.W - halfW;
        hd.vx = -Math.abs(hd.vx) * 0.35;
      }
    }
    for (let i = heads.length - 1; i >= 0; i--) {
      if (test && heads[i].life <= 0) heads.splice(i, 1);
    }

    state.muzzleFlashTimer = Math.max(0, state.muzzleFlashTimer - dt);

    // fade blood decals (test room only — wave decals are permanent)
    for (let i = decals.length - 1; i >= 0; i--) {
      const d = decals[i];
      if (d.life !== undefined) {
        d.life -= dt;
        if (d.life <= 0) decals.splice(i, 1);
      }
    }
  }

  function updateWaves(dt) {
    if (state.over) return;

    if (state.waveRemaining > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) spawnWaveBatch();
    }

    if (zombies.length === 0 && state.waveRemaining <= 0) {
      if (!state.betweenWaves) {
        state.betweenWaves = true;
        state.waveDelay = 2.2;
        showToast('WAVE CLEARED');
      } else {
        state.waveDelay -= dt;
        if (state.waveDelay <= 0) {
          state.wave++;
          startWave();
          updateHUD();
        }
      }
    }
  }

  function update(dt) {
    if (state.mode === 'menu') return;

    state.hurtFlash = Math.max(0, state.hurtFlash - dt * 2.4);
    state.woodSfxCd = Math.max(0, state.woodSfxCd - dt);

    if (state.over) {
      updateEffects(dt);
      return;
    }

    state.fireCd = Math.max(0, state.fireCd - dt);
    player.hurtCd = Math.max(0, player.hurtCd - dt);

    updateMovement(dt);
    updateAim();
    updateWeapon(dt);
    updateZombies(dt);
    updateBullets(dt);
    updateEffects(dt);

    if (zombies.some((z) => z.dead)) zombies = zombies.filter((z) => !z.dead);

    if (state.mode === 'test') {
      // respawn the dummy exactly 3s after it died
      if (state.testRespawnT > 0) {
        state.testRespawnT -= dt;
        if (state.testRespawnT <= 0) {
          state.testRespawnT = 0;
          spawnTestDummy();
        }
      }
      updateHUD();
      return;
    }

    updateWaves(dt);

    if (zombies.length > 0) {
      groanTimer -= dt;
      if (groanTimer <= 0) {
        groanTimer = rnd(4, 9);
        Sound.play('playZombieGroan');
      }
    }

    // Footstep shuffle only while at least one zombie is actually advancing.
    if (zombies.some((z) => z.moved)) {
      zombieStepTimer -= dt;
      if (zombieStepTimer <= 0) {
        zombieStepTimer = 0.45 + Math.random() * 0.08;
        Sound.play('playZombieStep');
      }
    } else {
      zombieStepTimer = 0.18;
    }

    updateHUD();
  }

  /* ===================== RENDER ===================== */
  function rr(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawBackground() {
    const W = L.W;
    const H = L.H;

    if (state.scene === 'test') {
      drawTestRoom();
      return;
    }

    // Sky: one continuous 1.3 * screen-width strip with a fixed Y.
    // Buildings and road are single fixed-size stretched strips (no tiling,
    // no wrap-around modulo, no source cropping and no scale changes).
    const layerW = W * 1.3;
    const margin = (layerW - W) * 0.5;
    const centerOffset = player.x - W * 0.5;

    // 1. Sky — full screen, light horizontal parallax
    const skyShift = centerOffset * 0.12;
    if (IMG.bg_sky.ready) {
      ctx.drawImage(IMG.bg_sky, -margin + skyShift, 0, layerW, H);
    } else {
      ctx.fillStyle = '#88aec9';
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Buildings — one solid stretched rectangle, fixed vertically
    const bh = H * 0.48;
    const by = L.roadTop - bh;
    const buildingsW = W + 300;
    const buildingsX = -150 - (player.x - W * 0.8) * 0.25;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, L.roadTop);
    ctx.clip();
    if (IMG.bg_buildings.ready) {
      ctx.drawImage(IMG.bg_buildings, buildingsX, by, buildingsW, bh);
    } else {
      ctx.fillStyle = '#3b3b3e';
      ctx.fillRect(0, by, W, bh);
    }
    ctx.restore();

    // 3. Asphalt — one solid stretched rectangle, fixed vertically
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, L.roadTop, W, H - L.roadTop);
    ctx.clip();
    ctx.fillStyle = '#6d6d6d';
    ctx.fillRect(0, L.roadTop, W, H - L.roadTop);
    if (IMG.bg_road.ready) {
      const roadW = W + 200;
      const roadX = -100 - (player.x - W * 0.8) * 0.1;
      const rh = W * 9 / 16;
      ctx.drawImage(IMG.bg_road, roadX, H - rh, roadW, rh);
    }
    ctx.restore();
  }

  function drawTestRoom() {
    const W = L.W;
    const H = L.H;
    const left = L.roomLeft;
    const right = L.roomRight;
    const top = L.roomTop;
    const bottom = L.roomBottom;
    const floor = L.roomFloorTop;

    // dark neutral frame outside the room
    ctx.fillStyle = '#b9c0c7';
    ctx.fillRect(0, 0, W, H);

    // wall
    const wall = ctx.createLinearGradient(0, top, 0, floor);
    wall.addColorStop(0, '#ffffff');
    wall.addColorStop(1, '#eef1f5');
    ctx.fillStyle = wall;
    ctx.fillRect(left, top, right - left, floor - top);

    // floor
    const fl = ctx.createLinearGradient(0, floor, 0, bottom);
    fl.addColorStop(0, '#e2e7ec');
    fl.addColorStop(1, '#cfd6de');
    ctx.fillStyle = fl;
    ctx.fillRect(left, floor, right - left, bottom - floor);

    // floor tiles
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, floor, right - left, bottom - floor);
    ctx.clip();
    ctx.strokeStyle = 'rgba(120,133,148,0.18)';
    ctx.lineWidth = 1;
    const stepX = (right - left) / 8;
    const stepY = (bottom - floor) / 5;
    for (let i = 1; i < 8; i++) {
      const x = left + stepX * i;
      ctx.beginPath();
      ctx.moveTo(x, floor);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (let i = 1; i < 5; i++) {
      const y = floor + stepY * i;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.restore();

    // wall panels
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, floor - top);
    ctx.clip();
    ctx.strokeStyle = 'rgba(150,161,173,0.16)';
    ctx.lineWidth = Math.max(1, H * 0.002);
    for (let i = 1; i < 5; i++) {
      const x = left + ((right - left) / 5) * i;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, floor);
      ctx.stroke();
    }
    ctx.restore();

    // skirting board
    ctx.fillStyle = 'rgba(125,137,150,0.28)';
    ctx.fillRect(left, floor - Math.max(3, H * 0.008), right - left, Math.max(3, H * 0.008));

    // room outline / soft inner shadow
    ctx.save();
    ctx.strokeStyle = 'rgba(90,101,113,0.35)';
    ctx.lineWidth = Math.max(1.5, H * 0.0025);
    ctx.strokeRect(left, top, right - left, bottom - top);
    const vg = ctx.createRadialGradient(W / 2, H * 0.5, H * 0.14, W / 2, H * 0.5, H * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(34,41,49,0.20)');
    ctx.fillStyle = vg;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.restore();
  }

  function drawDecals() {
    ctx.save();
    ctx.fillStyle = '#4a0a0a';
    for (const d of decals) {
      const fade = d.life === undefined ? 1 : clamp(d.life / 2.5, 0, 1);
      ctx.globalAlpha = d.a * fade;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBarricade() {
    if (state.scene !== 'waves' || state.breach || barricade.hp <= 0) return;
    const h = L.barH;
    const w = h;

    if (IMG.barricade.ready) {
      ctx.drawImage(IMG.barricade, L.barX - w / 2, L.barBottom - h, w, h);
    } else {
      ctx.fillStyle = '#5a3a1e';
      ctx.fillRect(L.barX - L.barW / 2, L.barTop, L.barW, L.barH);
    }
  }

  function drawCorpses() {
    for (const c of corpses) {
      const base = c.fadeAll ? clamp(c.life / 2.5, 0, 1) : 1;
      const alpha = base * (c.alpha === undefined ? 1 : c.alpha);
      let rw;
      let rh;
      let ox;
      let oy;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      if (c.headless) {
        const cw = c.h * 0.468;
        const ch = c.h * 0.615;
        rw = cw;
        rh = ch;
        ox = -cw / 2;
        oy = -ch;
        if (IMG.zombie.ready) ctx.drawImage(IMG.zombie, 59, 71, 102, 134, ox, oy, cw, ch);
        else { ctx.fillStyle = '#5e0'; ctx.fillRect(ox, oy, cw, ch); }
      } else {
        rw = c.h;
        rh = c.h;
        ox = -c.h / 2;
        oy = -c.h;
        if (IMG.zombie.ready) ctx.drawImage(IMG.zombie, ox, oy, c.h, c.h);
        else { ctx.fillStyle = '#5e0'; ctx.fillRect(-c.h * 0.234, -c.h * 0.82, c.h * 0.468, c.h * 0.82); }
      }

      // Keep accumulated wounds on the fallen body, rotated with it.
      if (c.wounds && c.wounds.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, rw, rh);
        ctx.clip();
        ctx.fillStyle = '#420606';
        for (const wd of c.wounds) {
          ctx.globalAlpha = alpha * wd.a;
          ctx.beginPath();
          ctx.ellipse(
            ox + rw * wd.nx,
            oy + rh * wd.ny,
            rw * wd.rx,
            rh * wd.ry,
            wd.rot,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawShadow(x, y, rx, ry) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWeapon() {
    const ph = player.h;
    const gx = player.x - 10;
    const gy = player.y - ph * 0.55;

    if (state.weapon === 'pistol') {
      const s = ph * 0.85;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(aimAngle - Math.PI);
      if (Math.cos(aimAngle) >= 0) ctx.scale(1, -1);
      if (IMG.weapon_pistol.ready) ctx.drawImage(IMG.weapon_pistol, -s / 2, -s / 2, s, s);
      else { ctx.fillStyle = '#333'; ctx.fillRect(-s * 0.3, -s * 0.08, s * 0.6, s * 0.16); }
      if (state.muzzleFlashTimer > 0) {
        const fa = clamp(state.muzzleFlashTimer / 0.06, 0, 1);
        const len = s * 0.18 * (0.6 + fa * 0.4);
        ctx.save();
        ctx.translate(-s * 0.36, -s * 0.02);
        ctx.fillStyle = 'rgba(255,225,120,' + (0.85 * fa).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.22);
        ctx.lineTo(-len, 0);
        ctx.lineTo(0, len * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else {
      const s = ph * 1.25;
      let rot = -0.12;
      if (state.swingT > 0) {
        const p = 1 - state.swingT / state.swingDur;
        const e = 1 - Math.pow(1 - p, 2);
        rot = 0.25 - 2.4 * e;
      }
      ctx.save();
      ctx.translate(player.x - ph * 0.02, player.y - ph * 0.55);
      if (player.facing > 0) ctx.scale(-1, 1);
      ctx.rotate(rot);
      if (IMG.weapon_melee.ready) ctx.drawImage(IMG.weapon_melee, -s / 2, -s * 0.93, s, s);
      else { ctx.fillStyle = '#7a5230'; ctx.fillRect(-s * 0.05, -s * 0.85, s * 0.1, s * 0.85); }
      ctx.restore();
    }
  }

  function drawPlayer() {
    const h = player.h;
    const w = h;
    drawShadow(player.x, player.y, w * 0.23, h * 0.05);

    if (IMG.player.ready) {
      ctx.save();
      ctx.translate(player.x, player.y);
      if (player.facing > 0) ctx.scale(-1, 1);
      ctx.drawImage(IMG.player, -w / 2, -h, w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = '#cf2222';
      ctx.fillRect(player.x - w * 0.234, player.y - h * 0.82, w * 0.468, h * 0.82);
    }

    drawWeapon();
  }

  function drawZombie(z) {
    const h = z.h;
    const w = h;
    const bob = Math.sin(z.walkT) * h * 0.008;
    const sway = z.stunTimer > 0 ? Math.sin(z.walkT * 1.6) * h * 0.012 : 0;
    const x = z.x + sway;
    const top = z.y - h + bob;

    drawShadow(x, z.y, w * 0.23, h * 0.05);

    if (IMG.zombie.ready) {
      ctx.drawImage(IMG.zombie, x - w / 2, top, w, h);
    } else {
      ctx.fillStyle = '#54c400';
      ctx.fillRect(x - w * 0.234, z.y - h * 0.82, w * 0.468, h * 0.82);
    }

    // Accumulated bullet/bat wounds, clipped to the zombie sprite bounds.
    if (z.wounds && z.wounds.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - w / 2, top, w, h);
      ctx.clip();
      ctx.fillStyle = '#420606';
      for (const wd of z.wounds) {
        ctx.globalAlpha = wd.a;
        ctx.beginPath();
        ctx.ellipse(
          x - w / 2 + w * wd.nx,
          top + h * wd.ny,
          w * wd.rx,
          h * wd.ry,
          wd.rot,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }

    if (z.hitFlash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.55, z.hitFlash * 0.55);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - w * 0.234, top + h * 0.12, w * 0.468, h * 0.816);
      ctx.restore();
    }
  }

  function drawCharacters() {
    const list = [];
    for (const z of zombies) {
      if (!z.dead) list.push({ y: z.y, z: z });
    }
    list.push({ y: player.y, p: true });
    list.sort((a, b) => a.y - b.y);

    for (const item of list) {
      if (item.p) drawPlayer();
      else drawZombie(item.z);
    }
  }

  function drawHeads() {
    for (const hd of heads) {
      const base = hd.fadeAll ? clamp(hd.life / 2.5, 0, 1) : 1;
      const alpha = base * (hd.alpha === undefined ? 1 : hd.alpha);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(hd.x, hd.y);
      ctx.rotate(hd.rot);
      if (IMG.zombie.ready) {
        ctx.drawImage(IMG.zombie, 59, 27, 102, 44.5, -hd.w / 2, -hd.hh / 2, hd.w, hd.hh);
      } else {
        ctx.fillStyle = '#54c400';
        ctx.fillRect(-hd.w / 2, -hd.hh / 2, hd.w, hd.hh);
      }

      // Wounds stay on the severed head while it lies on the road.
      if (hd.wounds && hd.wounds.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-hd.w / 2, -hd.hh / 2, hd.w, hd.hh);
        ctx.clip();
        ctx.fillStyle = '#420606';
        for (const wd of hd.wounds) {
          ctx.globalAlpha = alpha * wd.a;
          ctx.beginPath();
          ctx.ellipse(
            -hd.w / 2 + hd.w * wd.nx,
            -hd.hh / 2 + hd.hh * wd.ny,
            hd.w * wd.rx,
            hd.hh * wd.ry,
            wd.rot,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of parts) {
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBullets() {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,238,150,0.95)';
    ctx.lineWidth = Math.max(2, L.H * 0.004);
    for (const b of bullets) {
      ctx.beginPath();
      ctx.moveTo(b.x - b.vx * 0.01, b.y - b.vy * 0.01);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBars() {
    const H = L.H;
    const W = L.W;

    if (!state.breach && barricade.hp > 0 && state.scene === 'waves' && state.mode !== 'menu') {
      const bw = Math.min(160, W * 0.15);
      const x = L.barX - bw / 2;
      const y = L.barTop - Math.max(16, H * 0.024);
      const ratio = clamp(barricade.hp / barricade.maxHp, 0, 1);

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rr(x - 2, y - 2, bw + 4, 10, 5);
      ctx.fill();
      ctx.fillStyle = ratio > 0.5 ? '#7ee081' : (ratio > 0.25 ? '#ffc44d' : '#ff5d5d');
      rr(x, y, Math.max(0.001, bw * ratio), 6, 3);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 ' + Math.max(8, Math.round(H * 0.011)) + 'px "Segoe UI", system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('BARRICADE', L.barX, y - 6);
      ctx.restore();
    }

    const pw = player.h * 0.46;
    const px = player.x - pw / 2;
    const py = player.y - player.h * 0.94 - Math.max(10, H * 0.02);
    const pr = clamp(player.hp / player.maxHp, 0, 1);

    if (player.hp >= player.maxHp) return;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    rr(px - 1, py - 1, pw + 2, 7, 3.5);
    ctx.fill();
    ctx.fillStyle = pr > 0.5 ? '#7ee081' : (pr > 0.25 ? '#ffc44d' : '#ff5d5d');
    rr(px, py, Math.max(0.001, pw * pr), 5, 2.5);
    ctx.fill();
    ctx.restore();
  }

  function drawReticle() {
    if (state.mode === 'menu') return;
    if (!mouse.active || stickAim.mag > 0.1) return;
    const r = Math.max(7, L.H * 0.012);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - r * 1.7, mouse.y);
    ctx.lineTo(mouse.x - r * 0.55, mouse.y);
    ctx.moveTo(mouse.x + r * 0.55, mouse.y);
    ctx.lineTo(mouse.x + r * 1.7, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - r * 1.7);
    ctx.lineTo(mouse.x, mouse.y - r * 0.55);
    ctx.moveTo(mouse.x, mouse.y + r * 0.55);
    ctx.lineTo(mouse.x, mouse.y + r * 1.7);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    const W = L.W;
    const H = L.H;

    ctx.clearRect(0, 0, W, H);

    drawBackground();
    drawDecals();
    drawBarricade();
    drawCorpses();
    drawCharacters();
    drawHeads();
    drawParticles();
    drawBullets();
    drawBars();
    drawReticle();

    if (state.hurtFlash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, state.hurtFlash * 0.45);
      ctx.fillStyle = '#b00000';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /* ===================== BOOT ===================== */
  function initSplash() {
    const splash = document.getElementById('splash');
    if (!splash) return;
    const inner = splash.querySelector('.splash-inner');
    const timers = [];
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      for (const t of timers) clearTimeout(t);
      splash.classList.add('hide');
      setTimeout(() => {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
      }, 380);
    };

    splash.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      finish();
    }, { passive: false });
    splash.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        finish();
      }
    });

    requestAnimationFrame(() => {
      if (inner) inner.classList.add('show');
    });
    timers.push(setTimeout(() => {
      if (inner) inner.classList.add('out');
    }, 2300));
    timers.push(setTimeout(finish, 2950));
  }

  let last = performance.now();

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  resize();
  resetGame();
  showMenu();
  initSplash();
  requestAnimationFrame(frame);
})();
