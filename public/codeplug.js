// SPDX-License-Identifier: GPL-3.0-only
// The repeater's 640-byte memory image. No browser code here, so Node can test it.
export const SIZE = 640, BASE = 0x2d80, HEAD_END = 0x3a, FOOTER = 0x26b, MAX_CHANNELS = 16;
const USED = 0x5c, ID_SLOT = 0x67, CHECK = 0x6b, BANK = 0x6c, REC = 0x6f, IF = 44_850_000;
export const TONES = `67.0 69.3 71.9 74.4 77.0 79.7 82.5 85.4 88.5 91.5 94.8 97.4 100.0 103.5 107.2 110.9 114.8 118.8
123.0 127.3 131.8 136.5 141.3 146.2 151.4 156.7 162.2 167.9 173.8 179.9 186.2 192.8 203.5 206.5 210.7 218.1 225.7
229.1 233.6 241.8 250.3 254.1`.split(/\s+/);
export const DCS = `023 025 026 031 032 043 047 051 054 065 071 072 073 074 114 115 116 125 131 132 134 143 152 155
156 162 165 172 174 205 223 226 243 244 245 251 261 263 265 271 306 311 315 331 343 346 351 364 365 371 411 412 413
423 431 432 445 464 465 466 503 506 516 532 546 565 606 612 624 627 631 632 645 654 662 664 703 712 723 731 732 734
743 754`.split(/\s+/);
// Motorola's software sets an extra bit for these receive tones. Nobody knows why.
const FLAGGED = new Set([...TONES.filter(t => +t <= 114.8), '179.9', '203.5', '206.5', '225.7', '229.1', '250.3', '254.1']);
// Limits in MHz, then where the transmit ranges start and how wide they are, then the receive range edges.
// `tried` means this page's method has been used on a real one.
const V146 = { lo: 146, hi: 174, tx0: 144, txStep: 4, edges: [154, 164] };
const U444 = { lo: 444, hi: 474, tx0: 441.85, txStep: 4.3, edges: [454, 464] };
export const MODELS = {
  1: { name: 'M43GRC90C1AA', lo: 136, hi: 160, tx0: 133.6, txStep: 3.6 },
  2: { name: 'M43GRC90C2AA', ...V146 },
  3: { name: 'M44GRC90C2AA', ...U444, tried: true },
  4: { name: 'M44GRC90C4AA', lo: 470, hi: 494, tx0: 467.6, txStep: 3.6 },
  5: { name: 'M44GRC90C5AA', lo: 490, hi: 514, tx0: 497.6, txStep: 3.6 },
  6: { name: 'M03GRC90C2AA (low power)', ...V146 },
  7: { name: 'M04GRC90C2AA (low power)', ...U444 },
};

export const word = (b, at) => b[at] << 8 | b[at + 1];
const put = (b, at, v) => { b[at] = v >> 8; b[at + 1] = v & 255; };
export const sum = (b, from, to) => b.slice(from, to).reduce((a, x) => a + x, 0) & 255;
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const hex = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, '0');
const idAt = b => word(b, ID_SLOT) ? word(b, ID_SLOT) - BASE : 0;
export const count = b => b[BANK + 1];
export const model = b => b[10] === 0x0f && b[12] === 0x33 ? MODELS[b[11]] : undefined;
export const serial = b => String.fromCharCode(...b.slice(0, 10)).replace(/[^ -~]/g, '?').trim();

/** Throws unless the image is intact and is a model this page can edit. */
export function check(b) {
  if (b.length !== SIZE) throw Error(`This file has ${b.length} bytes. A repeater backup has ${SIZE}.`);
  if (!model(b)) throw Error('This is not a GR1225 or R1225 repeater model that this page knows.');
  const n = count(b), end = REC + 16 * n, used = word(b, USED), at = idAt(b);
  if (sum(b, 0, 19) || sum(b, HEAD_END, CHECK + 1) || b[BANK] !== 0x2f || n < 1 || n > MAX_CHANNELS || sum(b, BANK, end)
    || used < end || used > FOOTER) throw Error('A checksum or the layout is wrong. The settings are damaged.');
  if (at && (at < end || at > used - 15 || sum(b, at, at + 15))) throw Error('The Morse ID area is damaged.');
}

function fix(b) {
  b[CHECK] = -sum(b, HEAD_END, CHECK);
  b[BANK + 2] = 0;
  b[BANK + 2] = -sum(b, BANK, REC + 16 * count(b));
  if (idAt(b)) b[idAt(b) + 14] = -sum(b, idAt(b), idAt(b) + 14);
}

/** Applies a change to a copy, repairs the checksums and proves the result is sound. */
export function edit(old, change) {
  const b = Uint8Array.from(old);
  change(b);
  fix(b);
  check(b);
  if (!same(b.slice(0, HEAD_END), old.slice(0, HEAD_END)) || !same(b.slice(FOOTER), old.slice(FOOTER)))
    throw Error('Internal error: a protected byte changed.');
  return b;
}

/** Moves everything from `at` up to the used end, and the addresses that point there. */
function shift(b, at, delta) {
  const used = word(b, USED), tail = b.slice(at, used);
  if (used + delta > FOOTER || b.slice(used, used + Math.max(delta, 0)).some(x => x !== 0xff))
    throw Error('There is no room left in the repeater for that.');
  if (delta < 0) b.fill(0xff, used + delta, used);
  b.set(tail, at + delta);
  for (let s = 0x5f; s <= 0x69; s += 2) if (word(b, s) && word(b, s) - BASE >= at) put(b, s, word(b, s) + delta);
  put(b, USED, used + delta);
}

// ---- frequencies ----
const STEPS = [6250, 5000, 3750, 2500];
const REFS = [[2_100_000, 2], [2_400_000, 0], [2_225_000, 1]];
const vhf = m => m.lo < 200;
const inBand = (m, hz) => { if (!(Number.isInteger(hz) && hz >= m.lo * 1e6 && hz <= m.hi * 1e6)) throw Error(`This model tunes ${m.lo} to ${m.hi} MHz.`); };
const grid = () => Error('That frequency is not on a step this repeater can tune.');

export function decodeRx(m, w) {
  const v = w[0] << 16 | w[1] << 8 | w[2];
  if (v === 0xffffff || !!(v >> 20 & 1) !== vhf(m)) return undefined;
  return ((v >> 8 & 0x7ff) * (vhf(m) ? 64 : 128) + (v >> 1 & 0x7f)) * STEPS[v >> 22] + (vhf(m) ? -IF : IF);
}
export function encodeRx(m, hz, old) {
  inBand(m, hz);
  const lo = hz + (vhf(m) ? IF : -IF), p = vhf(m) ? 64 : 128, code = STEPS.findIndex(s => lo % s === 0);
  if (code < 0 || code === 3) throw grid();
  const t = lo / STEPS[code], n = Math.floor(t / p);
  return [old[0] & 0x28 | code << 6 | (vhf(m) ? 0x10 : 0) | n >> 8, n & 255, old[2] & 1 | t % p << 1];
}
export function decodeTx(m, w) {
  const v = w[0] << 16 | w[1] << 8 | w[2];
  if (v === 0xffffff) return null;
  if (!!(v >> 19 & 1) !== vhf(m)) return undefined;
  const ref = REFS.find(r => r[1] === v >> 22)?.[0] ?? 2_225_000;
  return ref * (10 - (v >> 5 & 15) + (33 - (v & 31)) * (vhf(m) ? 4 : 12)) + (v >> 9 & 1023) * STEPS[v >> 20 & 3];
}
export function encodeTx(m, hz) {
  if (hz === null) return [255, 255, 255];
  inBand(m, hz);
  // The first reference that keeps the fraction clear of 0, 1/2 and 1, as Motorola's software chooses.
  const clear = gap => REFS.find(([r]) => { const f = hz / r % 1; return f > gap && f < .5 - gap || f > .5 + gap && f < 1 - gap; });
  const [ref, code] = clear(.05) || clear(.02) || REFS[0];
  const s = STEPS.findIndex(x => hz % x === 0 && ref % x === 0);
  if (s < 0) throw grid();
  const k = Math.floor(hz / ref), n = (hz - k * ref) / STEPS[s], p = vhf(m) ? 4 : 12, r = (k + 6) % p, q = Math.floor((k + 6) / p);
  const v = code << 22 | s << 20 | (vhf(m) ? 1 << 19 : 0) | n << 9 | (r ? 16 - r : 16 - p) << 5 | (r ? 33 - q : 34 - q);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
const txRange = (m, hz) => Math.max(0, Math.min(7, Math.floor((hz - Math.round(m.tx0 * 1e6)) / Math.round(m.txStep * 1e6))));
const rxRange = (m, hz) => !m.edges ? 4 : hz < m.edges[0] * 1e6 ? 1 : hz <= m.edges[1] * 1e6 ? 2 : 4;
function nearHarmonic(rx) {
  const n = Math.floor(rx * 1e-6 * 0.5032206119162641), off = rx < 403e6 ? 15000 : 12500;
  return !((n + 1) * 1987001 > rx + off && n * 1987399 < rx - off);
}

// ---- tones: 'none', '118.8', 'D023N' (normal) or 'D023I' (inverted) ----
const KIND = { rx: { at: 7, mask: 0x2c, clock: 525000, tone: 0x04, N: 0x28, I: 0x0c }, tx: { at: 9, mask: 0x13, clock: 175000, tone: 0x01, N: 0x02, I: 0x13 } };
function getTone(r, k) {
  const { at, mask, clock, tone, N, I } = KIND[k], kind = r[12] & mask, w = word(r, at);
  if (!kind) return 'none';
  if (kind === tone) return TONES.find(t => Math.round(clock / t) === w);
  const code = w.toString(8).padStart(3, '0');
  return DCS.includes(code) ? kind === N ? `D${code}N` : kind === I ? `D${code}I` : undefined : undefined;
}
function setTone(r, k, value) {
  const { at, mask, clock, tone, ...digital } = KIND[k], d = /^D(\d{3})([NI])$/.exec(value);
  if (value !== 'none' && !TONES.includes(value) && !(d && DCS.includes(d[1]))) throw Error('Choose a tone from the list.');
  put(r, at, value === 'none' ? 0 : d ? parseInt(d[1], 8) : Math.round(clock / value));
  r[12] = r[12] & ~mask | (value === 'none' ? 0 : d ? digital[d[2]] : tone);
  if (k === 'rx') r[11] = r[11] & ~8 | (FLAGGED.has(value) ? 8 : 0);
}

// ---- channels ----
const bit = (at, mask) => ({ get: b => !!(b[at] & mask), set: (b, v) => { b[at] = b[at] & ~mask | (v ? mask : 0); } });
const rec = (b, i) => b.subarray(REC + 16 * i, REC + 16 * (i + 1));
const whole = (v, lo, hi) => { if (!Number.isInteger(v) || v < lo || v > hi) throw Error(`Use a whole number from ${lo} to ${hi}.`); return v; };
const HIGH = bit(11, 0x80), XPAND = bit(11, 0x40), NARROW = bit(13, 0x08);
const bcd = n => Math.floor(n / 10) << 4 | n % 10;
export const FIELDS = {
  alias: { label: 'Shows as', get: r => hex(r[0]), set: (r, v) => { if (!/^\d\d?$/.test(v)) throw Error('Use one or two digits.'); r[0] = bcd(+v); } },
  rx: { label: 'Receives', get: (r, m) => decodeRx(m, r.slice(1, 4)), set(r, v, m) {
    r.set(encodeRx(m, v, r.slice(1, 4)), 1);
    r[12] = r[12] & ~0x40 | (nearHarmonic(v) ? 0x40 : 0);
    r[13] = r[13] & ~7 | rxRange(m, v);
  } },
  tx: { label: 'Transmits', get: (r, m) => decodeTx(m, r.slice(4, 7)), set(r, v, m) {
    r.set(encodeTx(m, v), 4);
    if (v !== null) r[11] = r[11] & ~7 | txRange(m, v);
  } },
  rxTone: { label: 'Receive tone', get: r => getTone(r, 'rx'), set: (r, v) => setTone(r, 'rx', v) },
  txTone: { label: 'Transmit tone', get: r => getTone(r, 'tx'), set: (r, v) => setTone(r, 'tx', v) },
  timeout: { label: 'Time-out', get: r => r[14], set: (r, v) => { r[14] = whole(v, 0, 255); } },
  high: { label: 'High power', ...HIGH },
  narrow: { label: 'Narrow', ...NARROW },
  xpand: { label: 'X-Pand', ...XPAND },
};
export const channel = (b, i) => Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, f.get(rec(b, i), model(b))]));
export const channels = b => Array.from({ length: count(b) }, (_, i) => channel(b, i));

export const setChannel = (old, i, values) => edit(old, b => {
  whole(i, 0, count(b) - 1);
  for (const [k, v] of Object.entries(values)) {
    FIELDS[k].set(rec(b, i), v, model(b));
    if (k !== 'alias' && FIELDS[k].get(rec(b, i), model(b)) !== v) throw Error('That value did not encode correctly.');
  }
});
/** Adds copies of channel 1, or drops channels from the end. */
export const setCount = (old, n) => edit(old, b => {
  whole(n, 1, MAX_CHANNELS);
  const was = count(b);
  shift(b, REC + 16 * was, 16 * (n - was));
  b[BANK + 1] = n;
  for (let i = was; i < n; i++) { rec(b, i).set(rec(b, 0)); b[REC + 16 * i] = bcd(i + 1); }
});
export const removeChannel = (old, i) => edit(old, b => {
  const n = count(b);
  whole(i, 0, n - 1);
  if (n === 1) throw Error('The repeater needs at least one channel.');
  shift(b, REC + 16 * (i + 1), -16);
  b[BANK + 1] = n - 1;
  for (let j = i; j < n - 1; j++) b[REC + 16 * j] = bcd(j + 1);
});
/** Swaps two channels. The number shown stays with the position. */
export const swapChannels = (old, i, j) => edit(old, b => {
  const a = rec(b, i).slice(1), c = rec(b, j).slice(1);
  rec(b, i).set(c, 1);
  rec(b, j).set(a, 1);
});
/** Adds evenly spaced channels, all in Hz. They copy channel 1's power, spacing and time-out. */
export function addRun(old, { tx, offset, step, n, tone, replace }) {
  whole(n, 1, MAX_CHANNELS);
  const from = replace ? 0 : count(old);
  if (from + n > MAX_CHANNELS) throw Error(`The repeater holds ${MAX_CHANNELS} channels.`);
  let b = setCount(replace ? setCount(old, 1) : old, from + n);
  for (let i = 0; i < n; i++) b = setChannel(b, from + i, { alias: String(from + i + 1), tx: tx + step * i, rx: tx + step * i + offset, rxTone: tone, txTone: tone });
  return b;
}

// ---- settings for the whole repeater ----
const choice = (at, mask, options) => ({ options, get: b => b[at] & mask, set: (b, v) => {
  if (!options.some(o => o[0] === v)) throw Error('Choose a value from the list.');
  b[at] = b[at] & ~mask | v;
} });
const mode = choice(0x42, 7, [[1, 'Uni-Directional'], [2, 'Bi-Directional'], [3, 'Linked'], [4, 'External controller'], [0, 'Base station']]);
export const WIDE = {
  mode: { label: 'Operation mode', help: 'Uni-Directional for a normal repeater. Bi-Directional is for two R1225s working as a pair.', ...mode,
    set(b, v) {
      const was = mode.get(b);
      mode.set(b, v);
      if (v !== was && (!v || !was)) b[0x53] = v ? 9 : 0; // accessory delay, as Motorola's software does
    } },
  rptEn: { label: 'RPT EN button', help: 'What the front button does.', ...choice(0x3f, 255, [[5, 'Repeater Enable'], [0, 'Nothing / option board']]) },
  hang: { label: 'Hang time', help: 'Seconds it keeps transmitting after you stop.', ...choice(0x43, 7, [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n, `${n} s`])) },
  onHook: { label: 'Permanent on-hook', help: 'Turn on if no microphone is plugged in.', ...bit(0x43, 0x10) },
  beep: { label: 'Courtesy beep', help: 'A beep when someone stops talking.', ...bit(0x42, 0x40) },
  audio: { label: 'Repeater audio', help: 'How audio is passed through.', ...choice(0x46, 0x80, [[0x80, 'Flat'], [0, 'EIA (shaped)']]) },
  mute: { label: 'Mute internal speaker', ...bit(0x46, 0x10) },
  monitor: { label: 'Start in Monitor', help: 'Opens the receiver at power-up.', ...bit(0x42, 0x80) },
  unmute: { label: 'Unmute rule', help: 'Motorola names. Leave as is unless you use signalling.', ...choice(0x42, 0x20, [[0, 'AND/OR'], [0x20, 'AND/STD']]) },
  handset: { label: 'Handset', help: 'For a telephone-style handset.', ...bit(0x46, 0x20) },
  flatDpl: { label: 'Flat transmit DPL polarity', help: 'Only matters with digital tones.', ...bit(0x47, 0x01) },
  board: { label: 'Option board', help: 'Codes come from the M1225 mobile and are not confirmed on a repeater.',
    ...choice(0x5a, 255, [[0, 'None'], [1, 'Simple SelCall'], [2, 'Simple Decoder'], [0x13, 'Full Serial Interface']]) },
};
export const setWide = (old, key, v) => edit(old, b => WIDE[key].set(b, v));

// ---- Morse ID ----
export const ID_LABELS = { on: 'Send a Morse ID', text: 'Call sign', when: 'When', minutes: 'How often', pitch: 'Pitch', interrupt: 'Can be interrupted', muted: 'Keep it off the speaker', strip: 'PL strip' };
export const PITCHES = [750, 1000, 1250, 1500];
export function getId(b) {
  const at = idAt(b), f = b[at];
  if (!at) return null;
  const text = b.slice(at + 2, at + 14), end = text.indexOf(255);
  return { text: String.fromCharCode(...(end < 0 ? text : text.slice(0, end))).trim(), when: f & 3, pitch: PITCHES[f >> 4 & 3],
    minutes: f & 0x80 ? 15 : 10, interrupt: !!(f & 0x40), muted: !!(f & 8), strip: !!(f & 4) };
}
/** Pass null to remove the ID, or the values to change. Adds the area when missing. */
export const setId = (old, values) => edit(old, b => {
  let at = idAt(b);
  if (!values) {
    if (!at) return;
    put(b, ID_SLOT, 0);
    shift(b, at + 15, -15);
    b[0x43] &= ~0x20;
    return;
  }
  if (!at) {
    at = word(b, USED);
    shift(b, at, 15);
    b.set([0xf2, 0x20, ...Array(12).fill(32), 0], at);
    put(b, ID_SLOT, BASE + at);
  }
  b[0x43] |= 0x20;
  const v = { ...getId(b), ...values }, text = v.text.toUpperCase();
  if (!/^[A-Z0-9/]{0,12}$/.test(text)) throw Error('Use up to 12 letters, digits or /.');
  if (![1, 2].includes(v.when) || !PITCHES.includes(v.pitch) || ![10, 15].includes(v.minutes)) throw Error('Choose a value from the list.');
  b[at] = (v.minutes === 15 ? 0x80 : 0) | (v.interrupt ? 0x40 : 0) | PITCHES.indexOf(v.pitch) << 4 | (v.muted ? 8 : 0) | (v.strip ? 4 : 0) | v.when;
  if ('text' in values) b.set(text ? [...text.padEnd(12, '\xff')].map(c => c.charCodeAt(0)) : Array(12).fill(32), at + 2);
});

// ---- words for people ----
export const mhz = hz => hz === null ? 'receive only' : hz === undefined ? 'not understood' : (hz / 1e6).toFixed(5).replace(/0{1,2}$/, '');
const yes = v => v === true ? 'on' : v === false ? 'off' : v ?? 'not understood';
function facts(b) {
  const out = new Map();
  for (const f of Object.values(WIDE)) out.set(f.label, f.options ? f.options.find(o => o[0] === f.get(b))?.[1] ?? 'unknown' : yes(f.get(b)));
  const id = getId(b);
  out.set('Morse ID', id ? `${id.text || '(blank)'}, ${id.pitch} Hz, every ${id.minutes} min, ${{ 1: 'always', 2: 'only after activity' }[id.when] ?? 'unknown'}, `
    + `interruptible ${yes(id.interrupt)}, speaker muted ${yes(id.muted)}, PL strip ${yes(id.strip)}` : 'none');
  channels(b).forEach((c, i) => {
    for (const [k, f] of Object.entries(FIELDS)) out.set(`Channel ${i + 1}: ${f.label.toLowerCase()}`,
      k === 'rx' || k === 'tx' ? mhz(c[k]) : k === 'timeout' ? `${c[k]} s` : yes(c[k]));
  });
  return out;
}
export function changes(a, b) {
  const x = facts(a), y = facts(b), out = [];
  for (const k of new Set([...x.keys(), ...y.keys()])) if (x.get(k) !== y.get(k)) out.push([k, x.get(k) ?? 'none', y.get(k) ?? 'removed']);
  if (!out.length && !same(a, b)) out.push(['Other bytes', 'as read', 'different']);
  return out;
}
export function warnings(b) {
  const out = [], w = k => WIDE[k].get(b), id = getId(b);
  if (w('mode') === 2) out.push('Bi-Directional mode is for two R1225s. A single repeater in this mode can hear you and never repeat. Use Uni-Directional.');
  if (w('mode') === 0) out.push('Base station mode does not repeat.');
  if (w('rptEn') !== 5) out.push('The RPT EN button is not set to Repeater Enable, so you may not be able to turn repeating on.');
  if (!w('onHook')) out.push('Permanent on-hook is off. With no microphone plugged in, the repeater may think the mic has been picked up.');
  if (w('monitor')) out.push('It starts in Monitor, which opens the receiver at power-up.');
  if (id && !id.text) out.push('The Morse ID is on but blank.');
  channels(b).forEach((c, i) => {
    if (c.rx === c.tx) out.push(`Channel ${i + 1} receives and transmits on the same frequency, so it cannot repeat.`);
    if (c.rxTone === 'none') out.push(`Channel ${i + 1} has no receive tone. Any signal or noise on ${mhz(c.rx)} can key it.`);
    if (c.rxTone === undefined || c.txTone === undefined || c.rx === undefined || c.tx === undefined) out.push(`Channel ${i + 1} holds a value this page does not understand. It is kept as is unless you change it.`);
  });
  return out;
}

/** A made-up repeater to explore. It has a fake serial number, so it can never be written to a real one. */
export function example(kind = 3) {
  let b = new Uint8Array(SIZE).fill(255);
  b.fill(0, 0, 0x7f);
  b.set([...'EXAMPLE001'].map(c => c.charCodeAt(0)).concat(0x0f, kind, 0x33));
  b[18] = -sum(b, 0, 18);
  b[0x3f] = 5; b[0x42] = 0x42; b[0x43] = 1; b[0x46] = 0x80; b[0x53] = 9;
  put(b, USED, 0x7f);
  put(b, 0x5f, BASE + BANK);
  b[BANK] = 0x2f; b[BANK + 1] = 1;
  b[REC] = 1; b[REC + 14] = 60;
  b.set([...'EXAMPLE FILE'].map(c => c.charCodeAt(0)), FOOTER);
  fix(b);
  const tx = MODELS[kind].lo * 1e6 + 1_500_000, rx = tx + (MODELS[kind].lo < 200 ? 600_000 : 5_000_000);
  b = setChannel(b, 0, { rx, tx, high: true });
  b = setCount(b, 2);
  b = setChannel(b, 1, { rx: rx + 25_000, tx: tx + 25_000, rxTone: '103.5', txTone: '103.5' });
  return setId(b, { text: 'NOCALL' });
}
