/* ==========================================================================
   Soul Rush 3D — Procedural Web Audio Synthesizer
   Sekiro deflect bell-clangs, guard thuds, heavy ōdachi whooshes, sheath chink,
   lightning thunder-snaps, flagstone footsteps, gourd chime, taiko/gong.
   ========================================================================== */

let ac = null;
let noiseBuf = null;
let muted = false;
let ambientWind = null; // subtle gloomy forest wind / rooftop rain drone
let ambientTheme = 'temple';
let activeVoices = 0;
const MAX_VOICES = 28;

function ensureAudio() {
  if (muted) return null;
  if (!ac) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ac = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ac.state === 'suspended') {
    try { ac.resume(); } catch { /* wait for gesture */ }
  }
  if (!noiseBuf && ac) {
    const len = Math.floor(ac.sampleRate * 2.0);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  }
  return ac;
}

function envGain(ctx, v0, v1, t, dur) {
  const g = ctx.createGain();
  const safeDur = Math.max(0.01, Number.isFinite(dur) ? dur : 0.05);
  const safeV0 = Math.max(0.0001, Number.isFinite(v0) ? v0 : 0.001);
  const safeV1 = Math.max(0.0001, Number.isFinite(v1) ? v1 : 0.0001);
  try {
    g.gain.setValueAtTime(safeV0, t);
    g.gain.exponentialRampToValueAtTime(safeV1, t + safeDur);
  } catch { /* ignore invalid audio param schedule */ }
  g.connect(ctx.destination);
  return g;
}

function noise(ctx, t, dur, type, f0, f1, q, vol) {
  if (!noiseBuf || activeVoices >= MAX_VOICES) return;
  const safeDur = Math.max(0.01, Math.min(2.0, Number.isFinite(dur) ? dur : 0.1));
  const safeF0 = Math.max(30, Number.isFinite(f0) ? f0 : 400);
  const safeF1 = Math.max(35, Number.isFinite(f1) ? f1 : safeF0);
  try {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(safeF0, t);
    if (safeF1 !== safeF0) flt.frequency.exponentialRampToValueAtTime(safeF1, t + safeDur);
    flt.Q.value = q || 1;
    const g = envGain(ctx, vol, 0.0001, t, safeDur);
    src.connect(flt);
    flt.connect(g);
    activeVoices += 1;
    src.onended = () => {
      activeVoices = Math.max(0, activeVoices - 1);
      try { src.disconnect(); flt.disconnect(); g.disconnect(); } catch { /* noop */ }
    };
    src.start(t);
    src.stop(t + safeDur + 0.02);
  } catch { /* ignore audio scheduling error */ }
}

function tone(ctx, t, dur, type, f0, f1, vol) {
  if (activeVoices >= MAX_VOICES) return;
  const safeDur = Math.max(0.01, Math.min(2.5, Number.isFinite(dur) ? dur : 0.1));
  const safeF0 = Math.max(24, Number.isFinite(f0) ? f0 : 220);
  const safeF1 = Math.max(24, Number.isFinite(f1) ? f1 : safeF0);
  try {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(safeF0, t);
    if (safeF1 !== safeF0) osc.frequency.exponentialRampToValueAtTime(safeF1, t + safeDur);
    const g = envGain(ctx, vol, 0.0001, t, safeDur);
    osc.connect(g);
    activeVoices += 1;
    osc.onended = () => {
      activeVoices = Math.max(0, activeVoices - 1);
      try { osc.disconnect(); g.disconnect(); } catch { /* noop */ }
    };
    osc.start(t);
    osc.stop(t + safeDur + 0.02);
  } catch { /* ignore audio scheduling error */ }
}

export const Audio = {
  unlock() {
    ensureAudio();
  },
  isMuted() {
    return muted;
  },
  toggleMute() {
    muted = !muted;
    if (ambientWind) {
      const targetVol = muted ? 0.0001 : (
        ambientTheme === 'sanctuary' ? 0.042 : (
          ambientTheme === 'rooftop' ? 0.028 : (ambientTheme === 'sun_realm' ? 0.034 : 0.0001)
        )
      );
      ambientWind.gain.gain.setTargetAtTime(targetVol, ac ? ac.currentTime : 0, 0.15);
    }
    if (!muted) ensureAudio();
    return muted;
  },

  setAmbientTheme(theme) {
    ambientTheme = (theme === 'sanctuary' || theme === 'rooftop' || theme === 'sun_realm') ? theme : 'temple';
    if (!ac || muted) return;
    if (ambientTheme === 'sanctuary' || ambientTheme === 'rooftop' || ambientTheme === 'sun_realm') {
      if (!ambientWind && noiseBuf) {
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const flt = ac.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 185;
        flt.Q.value = 1.9;
        const gain = ac.createGain();
        gain.gain.value = 0.0001;
        src.connect(flt);
        flt.connect(gain);
        gain.connect(ac.destination);
        src.start();
        ambientWind = { src, flt, gain };
      }
      if (ambientWind) {
        const now = ac.currentTime;
        if (ambientTheme === 'rooftop') {
          ambientWind.flt.type = 'highpass';
          ambientWind.flt.frequency.setTargetAtTime(1650, now, 0.25); // soft rooftop night cyber-rain hiss
          ambientWind.flt.Q.setTargetAtTime(0.7, now, 0.25);
          ambientWind.gain.gain.setTargetAtTime(0.026, now, 0.4);
        } else if (ambientTheme === 'sun_realm') {
          ambientWind.flt.type = 'bandpass';
          ambientWind.flt.frequency.setTargetAtTime(320, now, 0.25); // high-altitude cloud wind rush
          ambientWind.flt.Q.setTargetAtTime(1.15, now, 0.25);
          ambientWind.gain.gain.setTargetAtTime(0.034, now, 0.4);
        } else {
          ambientWind.flt.type = 'bandpass';
          ambientWind.flt.frequency.setTargetAtTime(185, now, 0.25); // gloomy cathedral forest wind
          ambientWind.flt.Q.setTargetAtTime(1.9, now, 0.25);
          ambientWind.gain.gain.setTargetAtTime(0.042, now, 0.4);
        }
      }
    } else if (ambientWind) {
      ambientWind.gain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.35);
    }
  },

  playSlash(style) {
    if (style === 'greatsword_slash') { this.playGreatswordSwing(false); return; }
    if (style === 'greatsword_slam') { this.playGreatswordSwing(true); return; }
    if (style === 'plasma_slash') { this.playPlasmaSwing(false, false); return; }
    if (style === 'plasma_heavy') { this.playPlasmaSwing(true, false); return; }
    if (style === 'plasma_thrust') { this.playPlasmaSwing(false, false, true); return; }
    if (style === 'vardar_plasma') { this.playPlasmaSwing(false, true); return; }
    if (style === 'vardar_plasma_heavy') { this.playPlasmaSwing(true, true); return; }
    if (style === 'scythe') { this.playScytheSwing(false); return; }
    if (style === 'scythe_heavy') { this.playScytheSwing(true); return; }
    if (style === 'sun_slash') { this.playSunSwing(false); return; }
    if (style === 'sun_heavy') { this.playSunSwing(true); return; }
    if (style === 'halberd_slash' || style === 'halberd_spin' || style === 'halberd_heavy' || style === 'halberd_slam' || style === 'halberd_thrust') {
      this.playHalberdSwing(style);
      return;
    }
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (style === 'heavy') {
      noise(ctx, t, 0.25, 'bandpass', 620, 180, 1.3, 0.28);
      tone(ctx, t, 0.18, 'triangle', 170, 62, 0.16);
    } else if (style === 'thrust') {
      noise(ctx, t, 0.15, 'bandpass', 1850, 560, 2.2, 0.22);
      tone(ctx, t, 0.09, 'sine', 540, 220, 0.08);
    } else if (style === 'slash3') {
      noise(ctx, t, 0.16, 'bandpass', 1100, 340, 1.5, 0.22);
      tone(ctx, t, 0.10, 'triangle', 260, 110, 0.09);
    } else {
      noise(ctx, t, 0.13, 'bandpass', style === 'slash2' ? 1520 : 1260, 440, 1.6, 0.19);
    }
  },

  playHeavyGlint() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.22, 'sine', 880, 1340, 0.11);
    tone(ctx, t, 0.18, 'triangle', 1760, 2060, 0.06);
  },

  // Loud metallic steel-on-armor "CLANG" layered over punchy sword impact!
  playHit(heavy = false, deathblow = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const dur = deathblow ? 0.56 : (heavy ? 0.42 : 0.28);

    // Punchy physical body thud
    tone(ctx, t, heavy ? 0.20 : 0.13, 'sine', heavy ? 132 : 168, 42, heavy ? 0.34 : 0.24);
    noise(ctx, t, heavy ? 0.14 : 0.09, 'lowpass', heavy ? 1800 : 1400, 260, 1.0, heavy ? 0.24 : 0.16);

    // Loud forged-metal CLANG harmonic cluster (inharmonic steel partials + bright transient!)
    tone(ctx, t, dur, 'triangle', 1420 * pitchJitter, 1340 * pitchJitter, heavy ? 0.30 : 0.23);
    tone(ctx, t, dur * 1.15, 'sine', 2280 * pitchJitter, 2140 * pitchJitter, heavy ? 0.25 : 0.19);
    tone(ctx, t, dur * 0.85, 'square', 3360 * pitchJitter, 3120 * pitchJitter, heavy ? 0.11 : 0.08);
    tone(ctx, t, dur * 0.65, 'sine', 4680 * pitchJitter, 4360 * pitchJitter, heavy ? 0.12 : 0.09);
    noise(ctx, t, 0.065, 'highpass', 2400, 5200, 1.6, heavy ? 0.32 : 0.24);

    if (deathblow) {
      tone(ctx, t, 0.72, 'sine', 88, 30, 0.40);
      tone(ctx, t + 0.02, 0.60, 'triangle', 1960, 1780, 0.26);
      noise(ctx, t, 0.26, 'bandpass', 1600, 260, 1.0, 0.32);
    }
  },

  // Loud, unmistakable Sekiro forged-steel "CLANG!" on Perfect Deflect
  playDeflect(streak = 1) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const pitch = 1 + Math.min(streak, 6) * 0.04;
    tone(ctx, t, 0.44, 'triangle', 1780 * pitch, 1690 * pitch, 0.34);
    tone(ctx, t, 0.52, 'sine', 2740 * pitch, 2610 * pitch, 0.28);
    tone(ctx, t, 0.30, 'square', 3980 * pitch, 3720 * pitch, 0.12);
    tone(ctx, t, 0.26, 'sine', 5260 * pitch, 4880 * pitch, 0.14);
    tone(ctx, t, 0.12, 'sine', 220, 74, 0.24);
    noise(ctx, t, 0.075, 'highpass', 2600, 5400, 1.6, 0.34);
  },

  // Heavy metallic iron-on-steel block clang-thud for 0-HP-damage Posture Guard
  playGuardBlock(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, heavy ? 0.24 : 0.18, 'triangle', heavy ? 240 : 300, heavy ? 78 : 108, heavy ? 0.28 : 0.22);
    tone(ctx, t, heavy ? 0.26 : 0.20, 'triangle', heavy ? 860 : 980, heavy ? 740 : 880, heavy ? 0.22 : 0.17);
    tone(ctx, t, 0.22, 'sine', 1520, 1380, heavy ? 0.14 : 0.10);
    noise(ctx, t, heavy ? 0.15 : 0.11, 'bandpass', 1100, 260, 1.3, heavy ? 0.28 : 0.22);
  },

  playGuardRaise() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.05, 'bandpass', 2100, 1300, 2.2, 0.07);
    tone(ctx, t, 0.06, 'triangle', 620, 760, 0.04);
  },

  playPlayerHurt() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.24, 'sawtooth', 128, 38, 0.25);
    noise(ctx, t, 0.17, 'lowpass', 1050, 190, 1.1, 0.26);
  },

  playFootstep(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.045, 'bandpass', heavy ? 360 : 540, 160, 1.2, heavy ? 0.085 : 0.05);
    tone(ctx, t, 0.04, 'sine', heavy ? 95 : 130, 48, heavy ? 0.07 : 0.035);
  },

  playRoll() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.16, 'bandpass', 580, 240, 1.1, 0.14);
    tone(ctx, t + 0.04, 0.07, 'sine', 110, 52, 0.08);
  },

  // Crisp cloth-snap jump takeoff
  playJumpTakeoff() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.12, 'bandpass', 720, 1650, 1.4, 0.14);
    tone(ctx, t, 0.09, 'triangle', 165, 290, 0.08);
  },

  // Grounded stone-thud landing (heavier impact on Plunging Slam or Kuroda leaps)
  playJumpLand(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, heavy ? 0.22 : 0.10, 'sine', heavy ? 115 : 138, 38, heavy ? 0.30 : 0.14);
    noise(ctx, t, heavy ? 0.18 : 0.08, 'lowpass', heavy ? 950 : 620, 140, 1.1, heavy ? 0.25 : 0.12);
  },

  // Deep sub-bass rising charge hum for Roll-Only AOE wind-ups
  playAoeCharge(duration = 1.3) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const dur = Math.min(duration, 1.85);
    tone(ctx, t, dur, 'sine', 52, 148, 0.20);
    tone(ctx, t, dur, 'triangle', 104, 240, 0.08);
    noise(ctx, t, Math.min(dur, 0.65), 'bandpass', 240, 1180, 1.5, 0.12);
  },

  // Stark white-crimson pre-detonation warning flash chime (0.22-0.25s before blast!)
  playAoeFlash() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.24, 'triangle', 1320, 2180, 0.17);
    tone(ctx, t, 0.26, 'sawtooth', 660, 990, 0.10);
    noise(ctx, t, 0.07, 'highpass', 3000, 4800, 2.0, 0.12);
  },

  // Colossal rolling THUNDER "BOOM" detonation for Lightning AOEs (Stormbreaker, Nova, Eclipse)
  playAoeDetonate(massive = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Sharp initial lightning crack
    noise(ctx, t, 0.14, 'highpass', 2200, 4800, 1.2, 0.30);
    tone(ctx, t, 0.18, 'sawtooth', 980, 160, 0.14);
    // Massive sub-bass THUNDER BOOM shockwave
    tone(ctx, t, massive ? 1.15 : 0.85, 'sine', massive ? 88 : 102, 20, massive ? 0.46 : 0.40);
    tone(ctx, t + 0.015, massive ? 0.85 : 0.60, 'sawtooth', massive ? 145 : 175, 30, 0.22);
    // Rolling low-passed thunderclap rumble tail
    noise(ctx, t + 0.02, massive ? 1.28 : 0.95, 'lowpass', massive ? 920 : 780, 68, 0.85, massive ? 0.42 : 0.36);
    noise(ctx, t + 0.08, massive ? 1.05 : 0.72, 'bandpass', 220, 58, 0.7, massive ? 0.32 : 0.26);
  },

  // Harsh shattering steel/thunder clang on Guard Break against unparryable AOE!
  playGuardBreak() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.36, 'sawtooth', 920, 210, 0.24);
    tone(ctx, t, 0.42, 'square', 1480, 420, 0.14);
    tone(ctx, t, 0.34, 'sine', 130, 38, 0.30);
    noise(ctx, t, 0.24, 'bandpass', 3200, 480, 1.1, 0.30);
  },

  // Louder dramatic Sekiro posture-shatter crack when Player Posture hits 100/100!
  playPostureBreak() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.48, 'sawtooth', 1120, 175, 0.28);
    tone(ctx, t, 0.52, 'square', 1840, 360, 0.16);
    tone(ctx, t, 0.46, 'sine', 110, 30, 0.34);
    noise(ctx, t, 0.30, 'bandpass', 3600, 380, 1.0, 0.34);
  },

  // Hollow heavy iron-plate clang when hitting Kuroda during 0.55x hyper-armor wind-up!
  playArmorResist() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.22, 'triangle', 740, 620, 0.24);
    tone(ctx, t, 0.18, 'sine', 1260, 1080, 0.16);
    noise(ctx, t, 0.09, 'bandpass', 1800, 520, 2.0, 0.18);
  },

  // Faint secondary harmonic shiver right before a Delayed Feint release!
  playFeintGlint() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.14, 'sine', 1580, 2240, 0.10);
    tone(ctx, t + 0.02, 0.11, 'triangle', 2380, 1960, 0.07);
  },

  playHealSip() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.36, 'sine', 528, 660, 0.13);
    tone(ctx, t + 0.07, 0.42, 'sine', 792, 1056, 0.11);
    tone(ctx, t + 0.14, 0.38, 'triangle', 1056, 1320, 0.06);
  },

  playBossSwing(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, heavy ? 0.30 : 0.20, 'bandpass', heavy ? 460 : 780, heavy ? 120 : 210, 1.2, heavy ? 0.30 : 0.22);
    tone(ctx, t, heavy ? 0.22 : 0.13, 'triangle', heavy ? 145 : 210, 52, heavy ? 0.18 : 0.10);
  },

  playPerilousChime() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Iconic tense perilous kanji audio sting
    tone(ctx, t, 0.32, 'sawtooth', 580, 820, 0.11);
    tone(ctx, t, 0.35, 'triangle', 875, 1180, 0.13);
    tone(ctx, t + 0.03, 0.26, 'sine', 1320, 1760, 0.08);
  },

  playSheathChink() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.19, 'sine', 3180, 2900, 0.16);
    tone(ctx, t + 0.02, 0.25, 'triangle', 4420, 3960, 0.12);
    noise(ctx, t, 0.085, 'bandpass', 3800, 2300, 3.0, 0.15);
  },

  playIaiHiltFlash() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.26, 'sine', 2080, 3260, 0.18);
    tone(ctx, t, 0.22, 'triangle', 3120, 4280, 0.11);
    noise(ctx, t, 0.07, 'highpass', 3400, 5200, 2.0, 0.13);
  },

  // Lightning Iai Dash: electric crack + punchy thunder BOOM!
  playLightningDash() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.24, 'bandpass', 2800, 340, 1.1, 0.32);
    tone(ctx, t, 0.16, 'square', 1760, 520, 0.10);
    // Punchy thunder BOOM drop + rumble tail
    tone(ctx, t, 0.62, 'sine', 96, 24, 0.40);
    tone(ctx, t, 0.44, 'sawtooth', 185, 36, 0.20);
    noise(ctx, t + 0.02, 0.78, 'lowpass', 720, 75, 0.8, 0.34);
  },

  // Lightning Ground Fissure Detonation: loud crackling THUNDER "BOOM"!
  playLightningDetonate() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    // High-voltage lightning snap
    noise(ctx, t, 0.12, 'highpass', 2400, 5200, 1.3, 0.28);
    tone(ctx, t, 0.16, 'sawtooth', 1040, 190, 0.14);
    // Heavy sub-bass THUNDER BOOM + rolling rumble
    tone(ctx, t, 0.92, 'sine', 92, 22, 0.44);
    tone(ctx, t + 0.015, 0.65, 'sawtooth', 165, 32, 0.22);
    noise(ctx, t + 0.02, 1.05, 'lowpass', 880, 70, 0.85, 0.40);
    noise(ctx, t + 0.06, 0.85, 'bandpass', 240, 62, 0.75, 0.30);
  },

  playShockwave(isLightning = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (isLightning) {
      // Lightning-charged shockwave adds a crisp thunder BOOM!
      noise(ctx, t, 0.10, 'highpass', 2200, 4600, 1.3, 0.22);
      tone(ctx, t, 0.72, 'sine', 94, 24, 0.40);
      tone(ctx, t, 0.48, 'sawtooth', 165, 36, 0.18);
      noise(ctx, t + 0.02, 0.82, 'lowpass', 820, 75, 0.85, 0.34);
    } else {
      tone(ctx, t, 0.30, 'sine', 102, 34, 0.32);
      noise(ctx, t, 0.25, 'lowpass', 920, 160, 1.1, 0.25);
    }
  },

  // Deep Buddhist temple taiko drum + bronze gong for Posture Break, Phase 2 & Deathblow
  playTempleGong(intense = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.15, 'sine', intense ? 118 : 142, intense ? 86 : 132, 0.32);
    tone(ctx, t, 0.90, 'triangle', 286, 272, 0.17);
    tone(ctx, t, 0.65, 'sine', 428, 405, 0.11);
    if (intense) {
      noise(ctx, t, 0.45, 'bandpass', 1400, 180, 0.9, 0.26);
    }
  },

  playVictory() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.4, 'sine', 220, 220, 0.18);
    tone(ctx, t + 0.10, 1.3, 'triangle', 330, 330, 0.12);
    tone(ctx, t + 0.22, 1.35, 'sine', 440, 440, 0.12);
  },

  playDefeat() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.1, 'sine', 105, 58, 0.26);
    tone(ctx, t + 0.14, 0.95, 'triangle', 148, 86, 0.13);
  },

  /* ------------------------------------------------------------------------
     White Snake & Scarred Vanguard Procedural Web Audio SFX
     ------------------------------------------------------------------------ */
  // Deep whistling great-scythe whoosh with hollow air-cut tail
  playScytheSwing(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, heavy ? 0.34 : 0.22, 'bandpass', heavy ? 980 : 1380, heavy ? 170 : 280, 2.2, heavy ? 0.28 : 0.22);
    tone(ctx, t, heavy ? 0.26 : 0.16, 'sine', heavy ? 190 : 260, 68, heavy ? 0.18 : 0.11);
    tone(ctx, t + 0.02, 0.18, 'triangle', heavy ? 420 : 580, 180, 0.08);
  },

  // Deep resonant hollow cathedral bell chime + low bronze tail for Rift of the Pale Serpent!
  playRiftBell() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Deep tolling cathedral bell harmonics (minor third / fifth bronze partials)
    tone(ctx, t, 1.95, 'sine', 64, 58, 0.30);
    tone(ctx, t, 1.75, 'triangle', 146.8, 144, 0.24);
    tone(ctx, t + 0.01, 1.45, 'sine', 293.7, 289, 0.16);
    tone(ctx, t + 0.015, 1.20, 'sine', 349.2, 344, 0.12);
    tone(ctx, t + 0.02, 0.85, 'sine', 587.3, 578, 0.08);
    noise(ctx, t, 0.14, 'bandpass', 1250, 380, 1.8, 0.14);
  },

  // Crackling dark-void tear on Rift vertical slice wall eruption
  playRiftErupt() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.20, 'highpass', 2100, 5400, 1.1, 0.34);
    tone(ctx, t, 0.22, 'sawtooth', 780, 110, 0.18);
    tone(ctx, t, 0.96, 'sine', 82, 20, 0.44);
    tone(ctx, t + 0.015, 0.68, 'sawtooth', 140, 28, 0.22);
    noise(ctx, t + 0.02, 1.05, 'lowpass', 960, 62, 0.85, 0.38);
  },

  // Gritty dull metallic thud indicating White Snake armored 0.35x hit outside recovery frames
  playArmoredThud() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.14, 'triangle', 420, 260, 0.22);
    tone(ctx, t, 0.12, 'square', 680, 510, 0.07);
    noise(ctx, t, 0.08, 'bandpass', 920, 280, 2.4, 0.22);
  },

  // Massive low-end Ultra Greatsword air-roar whoosh
  playGreatswordSwing(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, heavy ? 0.38 : 0.28, 'bandpass', heavy ? 320 : 390, heavy ? 85 : 105, 1.1, heavy ? 0.34 : 0.28);
    tone(ctx, t, heavy ? 0.28 : 0.20, 'triangle', heavy ? 115 : 138, 38, heavy ? 0.28 : 0.22);
  },

  // Colossal Ultra Greatsword slab slam clang + earth-shaking bass roar
  playGreatswordSlam() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.42, 'sine', 92, 22, 0.42);
    tone(ctx, t, 0.34, 'triangle', 420, 185, 0.24);
    tone(ctx, t, 0.38, 'sine', 1120, 960, 0.16);
    noise(ctx, t, 0.32, 'lowpass', 1400, 110, 0.9, 0.36);
    noise(ctx, t, 0.14, 'highpass', 1800, 3800, 1.2, 0.20);
  },

  // Resonant dark-crimson chord burst on Scarred Vanguard's 1.5x LMB+RMB Crimson Flurry!
  playFlurryBurst() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.48, 'sawtooth', 146.8, 138, 0.14);
    tone(ctx, t, 0.48, 'triangle', 220, 212, 0.16);
    tone(ctx, t + 0.02, 0.44, 'triangle', 293.7, 286, 0.14);
    tone(ctx, t + 0.03, 0.38, 'sine', 440, 424, 0.12);
    tone(ctx, t, 0.32, 'sine', 98, 32, 0.32);
    noise(ctx, t, 0.22, 'bandpass', 1200, 340, 1.4, 0.26);
  },

  // Phase II "The Pale Serpent" — Deep raspy serpent scale hiss & slither sub-rumble!
  playSerpentHiss(intense = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const dur = intense ? 1.55 : 0.42;
    // Sibilant breathy serpent hiss band
    noise(ctx, t, dur, 'bandpass', intense ? 3400 : 2800, intense ? 1150 : 1550, 2.8, intense ? 0.26 : 0.15);
    noise(ctx, t + 0.04, dur * 0.85, 'highpass', 3900, 2100, 1.4, intense ? 0.15 : 0.09);
    // Low coiled muscle slither rumble
    tone(ctx, t, intense ? 1.25 : 0.30, 'sine', intense ? 78 : 92, intense ? 28 : 48, intense ? 0.32 : 0.14);
    if (intense) {
      tone(ctx, t + 0.08, 1.45, 'triangle', 146.8, 136, 0.16);
      tone(ctx, t + 0.12, 1.10, 'sawtooth', 110, 62, 0.10);
    }
  },

  // Crisp dual-tone minor cathedral chime for Phase II erratic fast-wind-up multi-Rifts!
  playErraticChime() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.72, 'triangle', 587.3, 580, 0.16);       // D5
    tone(ctx, t + 0.07, 0.82, 'sine', 698.5, 688, 0.15);    // F5 (minor 3rd tension)
    tone(ctx, t, 0.85, 'sine', 146.8, 138, 0.18);           // deep bronze root
    noise(ctx, t, 0.08, 'highpass', 2600, 4200, 1.6, 0.10);
  },

  // Razor-sharp hard-lock ping for Abyssal Line Cleave right at lock-in (t - 0.24s)
  playCleaveLock() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.22, 'sine', 1760, 2640, 0.16);
    tone(ctx, t, 0.18, 'triangle', 2980, 3840, 0.10);
    noise(ctx, t, 0.06, 'highpass', 3600, 5600, 1.8, 0.12);
  },

  // Razor-sharp void tear snap + sweeping corridor air-rip for Abyssal Line Cleave!
  playVoidCleave() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.26, 'highpass', 2400, 6000, 1.0, 0.34);
    noise(ctx, t + 0.02, 0.42, 'bandpass', 1800, 260, 1.4, 0.30);
    tone(ctx, t, 0.22, 'sawtooth', 980, 145, 0.20);
    tone(ctx, t, 0.56, 'sine', 96, 26, 0.38);
  },

  /* ------------------------------------------------------------------------
     Arena #3 — The Nobody (Cyberninja) & Vardar (Plasma Lord / Sentinel Mech)
     ------------------------------------------------------------------------ */
  // Humming plasma sword swing (bright cyan electric hum for Nobody; deeper red Vader-style buzz for Vardar!)
  playPlasmaSwing(heavy = false, isVardar = false, isThrust = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const baseF = isVardar ? (heavy ? 76 : 98) : (heavy ? 148 : 186);
    const dur = heavy ? 0.32 : (isThrust ? 0.20 : 0.17);
    tone(ctx, t, dur, 'sawtooth', baseF * 1.45, baseF * 0.72, heavy ? 0.19 : 0.13);
    tone(ctx, t, dur, 'triangle', baseF * 2.1, baseF * 1.05, heavy ? 0.16 : 0.11);
    noise(ctx, t, dur * 0.85, 'bandpass', isVardar ? 880 : 1850, isVardar ? 210 : 540, 2.2, heavy ? 0.24 : 0.16);
    if (isThrust) tone(ctx, t, 0.14, 'sine', 1240, 420, 0.11);
  },

  // High-speed metallic-digital shuriken ZING!
  playShurikenThrow() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.14, 'triangle', 1920, 3150, 0.15);
    tone(ctx, t + 0.02, 0.16, 'sine', 2840, 1480, 0.11);
    noise(ctx, t, 0.12, 'highpass', 3200, 6200, 1.8, 0.15);
  },

  // Electronic cyber-dash glitch whoosh
  playCyberDash() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.18, 'sawtooth', 620, 140, 0.13);
    tone(ctx, t + 0.015, 0.14, 'square', 1320, 420, 0.06);
    noise(ctx, t, 0.20, 'bandpass', 2600, 420, 1.5, 0.24);
  },

  // Deep Vader-style dark Force/Aura sub-bass charge hum
  playAuraCharge() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.82, 'sine', 54, 124, 0.26);
    tone(ctx, t, 0.78, 'sawtooth', 88, 172, 0.12);
    noise(ctx, t, 0.65, 'bandpass', 280, 960, 2.5, 0.14);
  },

  // Massive radial Force/Aura Shock-Blast boom!
  playAuraBurst() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.72, 'sine', 112, 24, 0.42);
    tone(ctx, t, 0.48, 'sawtooth', 210, 42, 0.20);
    noise(ctx, t, 0.58, 'lowpass', 1200, 88, 1.0, 0.36);
  },

  // Loud crimson energy-shield VWOM-PING deflection (when Aura Shields block slashes or shurikens!)
  playShieldDeflect() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.22, 'sine', 960, 1840, 0.18);
    tone(ctx, t, 0.24, 'sawtooth', 240, 118, 0.14);
    noise(ctx, t, 0.10, 'highpass', 2400, 5200, 1.6, 0.16);
  },

  // Rising dark plasma coil whine during Vardar Sudden Dash wind-up!
  playDashCharge(dur = 0.78) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const d = Math.max(0.30, Math.min(1.1, dur));
    tone(ctx, t, d, 'sawtooth', 84, 340, 0.14);
    tone(ctx, t, d, 'triangle', 168, 680, 0.12);
    noise(ctx, t, d * 0.9, 'bandpass', 420, 1950, 2.4, 0.14);
  },

  // Crisp unmistakable metallic warning PING at t - 0.28 s right before Vardar's Dash launches!
  playDashLockPing() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.24, 'sine', 1860, 2640, 0.24);
    tone(ctx, t, 0.22, 'triangle', 930, 1320, 0.18);
    tone(ctx, t + 0.02, 0.18, 'sine', 2790, 2240, 0.14);
    noise(ctx, t, 0.08, 'highpass', 3600, 6200, 1.8, 0.16);
  },

  // Metallic boot skid brake on wet rooftop deck after Vardar's Dash!
  playDashBrake() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.24, 'bandpass', 2400, 680, 2.2, 0.20);
    tone(ctx, t, 0.18, 'sawtooth', 260, 96, 0.08);
  },

  // Crimson cyber-teleport Blink-Step phase tear (Vardar gap-closer & flank assault!)
  playBlinkStep() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.16, 'sawtooth', 420, 92, 0.18);
    tone(ctx, t + 0.02, 0.15, 'square', 980, 260, 0.08);
    noise(ctx, t, 0.20, 'bandpass', 2200, 340, 1.6, 0.26);
  },

  // Dark gravity tractor swell for Crimson Force Pull!
  playForcePull() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.56, 'sine', 44, 132, 0.26);
    tone(ctx, t, 0.52, 'sawtooth', 72, 198, 0.14);
    noise(ctx, t, 0.48, 'bandpass', 180, 1150, 2.6, 0.18);
  },

  // Deep metallic rooftop deck slam + expanding ground shockwave boom
  playSlam() { this.playRooftopShockwave(); },
  playRooftopShockwave() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.62, 'sine', 94, 26, 0.40);
    tone(ctx, t, 0.34, 'triangle', 310, 115, 0.20);
    noise(ctx, t, 0.48, 'lowpass', 980, 110, 1.1, 0.32);
  },

  // Heavy servo-hydraulic lock + booming synth horn chime for SENTINEL OVERRIDE!
  playSentinelTransform() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Interlocking mechanical scale clanks
    for (let i = 0; i < 4; i++) {
      const st = t + i * 0.16;
      tone(ctx, st, 0.12, 'square', 420 + i * 110, 180, 0.10);
      noise(ctx, st, 0.08, 'bandpass', 1800, 620, 2.4, 0.18);
    }
    // Booming deep sci-fi brass/synth horn chord
    tone(ctx, t + 0.32, 1.85, 'sawtooth', 73.4, 71.0, 0.20);
    tone(ctx, t + 0.32, 1.85, 'sawtooth', 110.0, 108.0, 0.14);
    tone(ctx, t + 0.32, 1.85, 'sine', 55.0, 48.0, 0.32);
    noise(ctx, t + 0.55, 0.90, 'lowpass', 680, 110, 0.9, 0.24);
  },

  // Soaring turbine Hyperion Laser charge whine!
  playLaserCharge() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.45, 'sawtooth', 115, 920, 0.15);
    tone(ctx, t, 1.45, 'sine', 230, 1840, 0.14);
    tone(ctx, t, 1.35, 'triangle', 72, 165, 0.20);
    noise(ctx, t + 0.2, 1.25, 'bandpass', 480, 3400, 2.2, 0.16);
  },

  // Blinding searing Hyperion Laser beam roar!
  playLaserSweep() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.75, 'sawtooth', 142, 118, 0.22);
    tone(ctx, t, 1.75, 'square', 284, 240, 0.09);
    tone(ctx, t, 1.75, 'sine', 68, 54, 0.34);
    noise(ctx, t, 1.75, 'bandpass', 1800, 820, 1.1, 0.28);
  },

  // Rising turbine-chime warning right before Orbital Laser Circles erupt (t - 0.22 s)!
  playOrbitalChime() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.26, 'sine', 1240, 2280, 0.20);
    tone(ctx, t, 0.24, 'triangle', 620, 1140, 0.16);
    noise(ctx, t, 0.16, 'bandpass', 1800, 4600, 2.2, 0.14);
  },

  // Fierce flat-topped 0.78 m plasma disc ignition burst for Orbital Laser Circles Slam!
  playOrbitalErupt() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.42, 'sawtooth', 185, 58, 0.26);
    tone(ctx, t, 0.40, 'sine', 96, 32, 0.36);
    noise(ctx, t, 0.38, 'bandpass', 2200, 480, 1.2, 0.28);
  },

  /* ------------------------------------------------------------------------
     Arena #4 — The Sun King & The Crow Procedural Web Audio SFX
     ------------------------------------------------------------------------ */
  // Crackling blazing fire greatsword swing for The Sun King
  playSunSwing(heavy = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const dur = heavy ? 0.36 : 0.24;
    noise(ctx, t, dur, 'bandpass', heavy ? 780 : 1080, heavy ? 170 : 260, 1.2, heavy ? 0.32 : 0.24);
    noise(ctx, t + 0.02, dur * 0.75, 'highpass', 2200, 4200, 1.6, heavy ? 0.14 : 0.10); // crackling flame edge
    tone(ctx, t, dur * 0.9, 'triangle', heavy ? 165 : 220, heavy ? 54 : 84, heavy ? 0.22 : 0.15);
  },

  // Inward-pulling scorching ember swirl during Solar Flare AOE wind-up
  playSolarFlareCharge() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.85, 'sine', 62, 168, 0.24);
    tone(ctx, t, 0.82, 'triangle', 186, 440, 0.12);
    noise(ctx, t, 0.78, 'bandpass', 320, 1650, 1.8, 0.18);
  },

  // Blazing Solar Flare dome detonation roar
  playSolarFlareErupt() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.85, 'sine', 108, 24, 0.42);
    tone(ctx, t, 0.55, 'sawtooth', 195, 42, 0.20);
    noise(ctx, t, 0.78, 'lowpass', 1450, 95, 0.9, 0.38);
    noise(ctx, t, 0.24, 'highpass', 2000, 4800, 1.3, 0.18);
  },

  // Radiant golden choral bell chime when conjuring Blade of Dawn swords
  playBladeOfDawnChime() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.15, 'triangle', 523.25, 520, 0.18);       // C5
    tone(ctx, t + 0.04, 1.05, 'sine', 659.25, 654, 0.15);    // E5
    tone(ctx, t + 0.08, 0.95, 'sine', 783.99, 778, 0.14);    // G5
    tone(ctx, t + 0.12, 0.85, 'triangle', 1046.5, 1038, 0.10); // C6 shimmer
    noise(ctx, t, 0.14, 'highpass', 2800, 5200, 1.6, 0.10);
  },

  // Fiery phantom sword launch whistle
  playSunSwordLaunch() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.22, 'bandpass', 1650, 420, 1.8, 0.20);
    tone(ctx, t, 0.18, 'triangle', 680, 260, 0.11);
  },

  // Crystalline-solar harp/bow materialize shimmer when conjuring 5 Light Arrows (Sun King V)
  playLightArrowConjure() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.52, 'sine', 659.25, 1318.5, 0.18);
    tone(ctx, t + 0.05, 0.48, 'triangle', 987.77, 1975.5, 0.14);
    tone(ctx, t + 0.10, 0.44, 'sine', 1318.5, 2637.0, 0.11);
    noise(ctx, t, 0.24, 'bandpass', 2400, 5600, 2.2, 0.12);
  },

  // Crisp radiant solar bow-string twang + whistling arrow release
  playLightArrowFire() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.19, 'triangle', 1420, 520, 0.18);
    tone(ctx, t, 0.15, 'sine', 2480, 1180, 0.12);
    noise(ctx, t, 0.16, 'bandpass', 3200, 950, 2.1, 0.18);
  },

  // Crisp bright metallic ping when RMB deflecting a Blade of Dawn sword!
  playSunSwordDeflect() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.44, 'triangle', 2040, 1920, 0.30);
    tone(ctx, t, 0.50, 'sine', 3180, 3020, 0.24);
    tone(ctx, t, 0.24, 'sine', 4420, 4120, 0.14);
    noise(ctx, t, 0.09, 'highpass', 2800, 5600, 1.7, 0.26);
  },

  // Volcanic fire-column boom for Pillars of Cinder
  playCinderErupt() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.72, 'sine', 96, 22, 0.42);
    tone(ctx, t + 0.02, 0.52, 'sawtooth', 162, 36, 0.18);
    noise(ctx, t, 0.68, 'lowpass', 1200, 82, 0.85, 0.36);
    noise(ctx, t, 0.26, 'bandpass', 1800, 3600, 1.2, 0.16);
  },

  // Roaring horizontal fire corridor surge for Sunfall Leap Slam
  playSunFireLine() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.65, 'sine', 102, 28, 0.38);
    noise(ctx, t, 0.62, 'bandpass', 1200, 220, 1.1, 0.34);
    noise(ctx, t + 0.04, 0.45, 'highpass', 1800, 3800, 1.4, 0.16);
  },

  // Radiant golden flame ignition when Sun King enters seamless Solar Frenzy (<= 50% HP)
  playSolarFrenzy() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 1.35, 'sawtooth', 130.8, 129, 0.16);
    tone(ctx, t + 0.03, 1.25, 'triangle', 196.0, 194, 0.18);
    tone(ctx, t + 0.06, 1.15, 'sine', 261.6, 260, 0.16);
    tone(ctx, t, 0.65, 'sine', 78, 32, 0.34);
    noise(ctx, t, 0.58, 'bandpass', 1400, 320, 1.2, 0.26);
  },

  // Long forged halberd polearm swings, spins, thrusts & slams for The Crow
  playHalberdSwing(style) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (style === 'halberd_slam') {
      tone(ctx, t, 0.36, 'sine', 104, 26, 0.38);
      tone(ctx, t, 0.26, 'triangle', 480, 190, 0.20);
      noise(ctx, t, 0.28, 'lowpass', 1350, 140, 1.0, 0.32);
    } else if (style === 'halberd_heavy') {
      noise(ctx, t, 0.30, 'bandpass', 640, 140, 1.3, 0.30);
      tone(ctx, t, 0.22, 'triangle', 180, 62, 0.20);
    } else if (style === 'halberd_spin') {
      noise(ctx, t, 0.20, 'bandpass', 1420, 360, 1.9, 0.24);
      tone(ctx, t, 0.14, 'sine', 340, 140, 0.10);
    } else if (style === 'halberd_thrust') {
      noise(ctx, t, 0.16, 'bandpass', 2100, 620, 2.4, 0.22);
      tone(ctx, t, 0.10, 'sine', 620, 240, 0.09);
    } else {
      noise(ctx, t, 0.17, 'bandpass', 1180, 310, 1.7, 0.22);
      tone(ctx, t, 0.12, 'triangle', 260, 108, 0.11);
    }
  },

  // Rattling iron chain-link throw clatter for The Crow's V Chain-Hook
  playChainThrow() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const st = t + i * 0.032;
      tone(ctx, st, 0.055, 'triangle', 1750 + i * 210, 1420, 0.13);
      noise(ctx, st, 0.045, 'highpass', 3200, 5600, 2.2, 0.12);
    }
    noise(ctx, t, 0.18, 'bandpass', 1200, 420, 1.4, 0.18);
  },

  // Heavy taut iron clink-snap as chain coils around the boss's torso!
  playChainWrap() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.26, 'triangle', 1480, 1220, 0.28);
    tone(ctx, t + 0.025, 0.30, 'sine', 2420, 2180, 0.22);
    tone(ctx, t, 0.14, 'sine', 165, 58, 0.24);
    noise(ctx, t, 0.11, 'highpass', 2600, 5200, 1.9, 0.24);
  },

  // Taut iron winch zip + rushing crow wind during V Chain-Hook pull!
  playChainZip() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, t, 0.22, 'sawtooth', 420, 1260, 0.12);
    noise(ctx, t, 0.24, 'bandpass', 1800, 620, 1.5, 0.24);
  },

  // Soft feathery crow swoop roll
  playCrowDodge() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(ctx, t, 0.18, 'bandpass', 1120, 320, 1.5, 0.17);
    noise(ctx, t + 0.04, 0.12, 'highpass', 2400, 4200, 1.4, 0.08);
    tone(ctx, t + 0.03, 0.08, 'sine', 135, 62, 0.08);
  }
};
