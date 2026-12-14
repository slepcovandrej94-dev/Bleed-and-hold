class AudioSystem {
  constructor() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;
      this.masterGain.connect(this.ctx.destination);
      this.enabled = true;
    } catch (e) {
      this.enabled = false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _noise(duration, gain) {
    if (!this.enabled) return;
    const bufSize = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    return { src, g };
  }

  playGunshot() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Low boom
    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(180, now);
    osc1.frequency.exponentialRampToValueAtTime(40, now + 0.15);
    g1.gain.setValueAtTime(1.2, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc1.connect(g1);
    g1.connect(this.masterGain);
    osc1.start(now);
    osc1.stop(now + 0.2);

    // Mid crack
    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(400, now);
    osc2.frequency.exponentialRampToValueAtTime(100, now + 0.08);
    g2.gain.setValueAtTime(0.8, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc2.connect(g2);
    g2.connect(this.masterGain);
    osc2.start(now);
    osc2.stop(now + 0.1);

    // Noise burst (crack)
    const bufSize = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.15));
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 1200;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(1.5, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noiseSrc.connect(hpf);
    hpf.connect(ng);
    ng.connect(this.masterGain);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.12);
  }

  playShellCasing() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime + 0.05;

    // Metallic ring - two slightly detuned oscillators
    const freqs = [3200, 3350, 5000];
    freqs.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const delay = i * 0.015;
      g.gain.setValueAtTime(0, now + delay);
      g.gain.setValueAtTime(0.15, now + delay + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.4);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.5);
    });

    // Click of casing hitting ground
    const clickBuf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.02), this.ctx.sampleRate);
    const cd = clickBuf.getChannelData(0);
    for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / 50);
    const cs = this.ctx.createBufferSource();
    cs.buffer = clickBuf;
    const cg = this.ctx.createGain();
    cg.gain.value = 0.3;
    cs.connect(cg);
    cg.connect(this.masterGain);
    cs.start(now + 0.1);
  }

  playEmptyClick() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(800, now);
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.03);
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  playReload() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Double metallic click: magazine out, fresh magazine in.
    this._playMetalClick(now, 0.38);
    this._playMetalClick(now + 0.11, 0.3);
  }

  _playMetalClick(time, gain) {
    // Sharp metallic transient.
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2600 + Math.random() * 500, time);
    osc.frequency.exponentialRampToValueAtTime(700, time + 0.035);
    g.gain.setValueAtTime(gain * 0.5, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.05);

    // Filtered noise tick for the metal "clack".
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.03));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.18));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 2200;
    const ng = this.ctx.createGain();
    ng.gain.value = gain;
    src.connect(hpf);
    hpf.connect(ng);
    ng.connect(this.masterGain);
    src.start(time);
  }

  playWeaponSwap() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Short cloth/gear rustle.
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.09));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.6 * Math.sin(Math.PI * i / bufSize);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.value = 0.22;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Equipment "chak" at the end.
    this._playMetalClick(now + 0.07, 0.22);
  }

  playWoodHit() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Dry wooden crack.
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.1));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620 + Math.random() * 240;
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Hollow trunk knock.
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 + Math.random() * 60, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.08);
    og.gain.setValueAtTime(0.3, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playBarricadeBreak() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Loud splintering boards.
    for (let k = 0; k < 4; k++) {
      const t = now + k * 0.055 + Math.random() * 0.03;
      const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.22));
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.18));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 500 + k * 280;
      bp.Q.value = 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.85 - k * 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
    }

    // Low impact of the collapsing structure.
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.4);
    og.gain.setValueAtTime(0.8, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  playFootstep() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Low body impact of the boot (~110 Hz), clearly felt on phone speakers.
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + Math.random() * 15, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);

    // Sole scuff on asphalt: band-passed noise in the 400-800 Hz band.
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.085));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420 + Math.random() * 360;
    bp.Q.value = 0.9;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
  }

  playZombieStep() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // A small crowd of dragging feet: two overlapping filtered scuffs.
    for (let k = 0; k < 2; k++) {
      const t = now + k * 0.028;
      const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.13));
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / bufSize);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 400 + Math.random() * 400;
      bp.Q.value = 0.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.055 - k * 0.012, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
    }

    // Soft weight of the body on the ground.
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(80 + Math.random() * 20, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.08);
    og.gain.setValueAtTime(0.05, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playBulletFlesh() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Dull wet slap.
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.11));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.24));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520 + Math.random() * 260;
    bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.7, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Squelchy pitch drop.
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.07);
    og.gain.setValueAtTime(0.5, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playBulletHeadshot() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Heavy wet impact.
    const bufSize = Math.max(1, Math.floor(this.ctx.sampleRate * 0.16));
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.2));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 720;
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Bone crunch: two short high crack bursts.
    for (let k = 0; k < 2; k++) {
      const t = now + 0.015 + k * 0.045;
      const cs = Math.max(1, Math.floor(this.ctx.sampleRate * 0.045));
      const cb = this.ctx.createBuffer(1, cs, this.ctx.sampleRate);
      const cd = cb.getChannelData(0);
      for (let i = 0; i < cs; i++) {
        cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cs * 0.16));
      }
      const csrc = this.ctx.createBufferSource();
      csrc.buffer = cb;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1600;
      const cg = this.ctx.createGain();
      cg.gain.value = 0.42 - k * 0.12;
      csrc.connect(hp);
      hp.connect(cg);
      cg.connect(this.masterGain);
      csrc.start(t);
    }

    // Low thud under the crunch.
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.13);
    og.gain.setValueAtTime(0.6, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  _playMechClick(time, freq, gain) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq * 1000, time);
    osc.frequency.exponentialRampToValueAtTime(100, time + 0.04);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  _playThud(time, gain) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(50, time + 0.1);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  _playSlideRack(time) {
    const bufSize = Math.floor(this.ctx.sampleRate * 0.08);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.5 * Math.sin(Math.PI * i / bufSize);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'bandpass';
    hpf.frequency.value = 2000;
    hpf.Q.value = 0.5;
    const g = this.ctx.createGain();
    g.gain.value = 0.4;
    src.connect(hpf);
    hpf.connect(g);
    g.connect(this.masterGain);
    src.start(time);
  }

  playFleshHit() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Wet squelch - low filtered noise burst
    const bufSize = Math.floor(this.ctx.sampleRate * 0.08);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 800;
    lpf.Q.value = 2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    // Pitch bend oscillator for wet quality
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.05);
    og.gain.setValueAtTime(0.3, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);

    src.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  playBoneBreak() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Sharp crack
    const bufSize = Math.floor(this.ctx.sampleRate * 0.05);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.1));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 2000;

    const g = this.ctx.createGain();
    g.gain.value = 0.8;

    src.connect(hpf);
    hpf.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Secondary lower crack
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(100, now + 0.04);
    og.gain.setValueAtTime(0.5, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playZombieGroan() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    const baseFreq = 55 + Math.random() * 45;

    // Main guttural saw.
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.setValueAtTime(baseFreq * 1.1, now + 0.2);
    osc.frequency.setValueAtTime(baseFreq * 0.9, now + 0.5);

    lfo.type = 'sine';
    lfo.frequency.value = 4 + Math.random() * 3;
    lfoGain.gain.value = 15;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 520 + Math.random() * 220;
    lpf.Q.value = 3;

    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.1);
    g.gain.setValueAtTime(0.24, now + 0.4);
    g.gain.linearRampToValueAtTime(0, now + 0.7);

    osc.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.8);
    lfo.start(now);
    lfo.stop(now + 0.8);

    // Second detuned voice adds the wet "throat" edge.
    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(baseFreq * 1.52, now);
    osc2.frequency.linearRampToValueAtTime(baseFreq * 1.38, now + 0.55);
    g2.gain.setValueAtTime(0, now);
    g2.gain.linearRampToValueAtTime(0.07, now + 0.18);
    g2.gain.linearRampToValueAtTime(0, now + 0.68);
    const bp2 = this.ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = 380;
    bp2.Q.value = 4;
    osc2.connect(bp2);
    bp2.connect(g2);
    g2.connect(this.masterGain);
    osc2.start(now);
    osc2.stop(now + 0.72);
  }

  playZombieDeath() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(80, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.6);

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 400;

    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  playExplosion() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Big noise burst
    const bufSize = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 300;
    const g = this.ctx.createGain();
    g.gain.value = 1.5;
    src.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    src.start(now);

    // Bass thump
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(80, now);
    osc.frequency.exponentialRampToValueAtTime(20, now + 0.4);
    og.gain.setValueAtTime(1.0, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  playWaveStart() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;

    const freqs = [220, 277, 330, 440];
    freqs.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      const t = now + i * 0.12;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.05);
      g.gain.linearRampToValueAtTime(0, t + 0.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playPurchase() {
    if (!this.enabled) return;
    this.resume();
    const now = this.ctx.currentTime;
    const freqs = [440, 550, 660];
    freqs.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + i * 0.08;
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }
}
