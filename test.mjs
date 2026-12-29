// Run: node --test    Optional: OLD=backup.bin NEW=expected.bin node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cp from './public/codeplug.js';
import { build, FILE } from './build-guide.mjs';
import { WIDE_TIPS, CHANNEL_TIPS, ID_TIPS } from './public/tips.js';
import { readAll, writeChanges, blocks, setSleep } from './public/radio.js';
setSleep(async () => {});

class FakeRepeater {
  rx = []; tx = []; open = false;
  constructor(memory, left = Infinity) { this.memory = Uint8Array.from(memory); this.left = left; }
  clear() { this.rx = []; }
  async read(n) { return this.rx.splice(0, n); }
  async write([v]) {
    this.rx.push(v);
    this.tx.push(v);
    if (this.tx.length % 2 === 0) return;
    const b = [];
    for (let i = 1; i < this.tx.length; i += 2) b.push(this.tx[i] - 48 << 4 | this.tx[i + 1] - 48);
    if (b.length < 6 || b[1] === 0x59 && b.length < 6 + b[2]) return;
    assert.equal(cp.sum(b, 0, b.length), 0);
    this.tx = [];
    const at = cp.word(b, 3) - cp.BASE, n = b[2] - 1;
    let reply = [0, 0x24, 0, 0, 0];
    if (b[1] === 0x79) { assert.equal(n, 16); reply = [0, 0x38, ...b.slice(2, 5), 0, ...this.memory.slice(at, at + n)]; }
    else if (b[1] === 0x59) {
      assert(this.open && at >= cp.HEAD_END);
      if (!this.left--) return;
      this.memory.set(b.slice(6, -1), at);
    } else this.open = b[1] === 0x21;
    reply.push(-cp.sum(reply, 0, reply.length) & 255);
    this.rx.push(0x1c, ...reply.flatMap(x => [48 + (x >> 4), 48 + (x & 15)]));
  }
}

test('every tunable frequency survives encoding', () => {
  for (const m of Object.values(cp.MODELS)) for (let hz = m.lo * 1e6; hz <= m.hi * 1e6; hz += 1250) {
    for (const [enc, dec] of [[h => cp.encodeRx(m, h, [0, 0, 0]), w => cp.decodeRx(m, w)], [h => cp.encodeTx(m, h), w => cp.decodeTx(m, w)]]) {
      let w;
      try { w = enc(hz); } catch (e) { assert(hz % 5000 && hz % 6250, `${hz}: ${e.message}`); continue; }
      assert.equal(dec(w), hz);
      assert(w.every(x => x >= 0 && x < 256));
    }
  }
  assert.throws(() => cp.encodeTx(cp.MODELS[3], 443_999_999));
  assert.throws(() => cp.encodeRx(cp.MODELS[3], 462_600_001, [0, 0, 0]));
});

test('every tone works both ways', () => {
  const b = cp.example();
  for (const t of ['none', ...cp.TONES, ...cp.DCS.flatMap(c => [`D${c}N`, `D${c}I`])]) {
    const c = cp.channel(cp.setChannel(b, 0, { rxTone: t, txTone: 'none' }), 0), d = cp.channel(cp.setChannel(b, 0, { rxTone: 'none', txTone: t }), 0);
    assert.deepEqual([c.rxTone, c.txTone, d.rxTone, d.txTone], [t, 'none', 'none', t]);
  }
  assert.throws(() => cp.setChannel(b, 0, { rxTone: '118' }));
});

test('settings, ID and channel edits undo cleanly', () => {
  const b = cp.example();
  cp.check(b);
  for (const [k, f] of Object.entries(cp.WIDE)) for (const v of f.options ? f.options.map(o => o[0]) : [true, false]) {
    const c = cp.setWide(b, k, v);
    assert.equal(f.get(c), v);
    assert(cp.same(cp.setWide(c, k, f.get(b)), b), k);
  }
  const none = cp.setId(b, null);
  assert.equal(cp.getId(none), null);
  assert(cp.same(cp.setId(none, { text: 'NOCALL' }), b));
  const want = { text: 'AB1CD/R', when: 1, pitch: 750, minutes: 10, interrupt: false, muted: true, strip: true };
  assert.deepEqual(cp.getId(cp.setId(b, want)), want);
  const full = cp.setCount(b, 16);
  assert.equal(cp.getId(full).text, 'NOCALL');
  assert(cp.same(cp.setCount(full, 2), b));
  assert(cp.same(cp.removeChannel(cp.setCount(b, 3), 2), b));
  assert(cp.same(cp.swapChannels(cp.swapChannels(b, 0, 1), 0, 1), b));
  assert.throws(() => cp.setCount(b, 17));
  assert.throws(() => cp.setChannel(b, 0, { timeout: NaN }));
  assert.equal(cp.channel(cp.setChannel(b, 0, { tx: null }), 0).tx, null);
  const run = { tx: 451_000_000, offset: 5_000_000, step: 12_500, n: 3, tone: '118.8' };
  assert.deepEqual(cp.channels(cp.addRun(b, run)).slice(2).map(c => [c.alias, c.tx, c.rx, c.rxTone]),
    [0, 1, 2].map(i => [`0${i + 3}`, 451_000_000 + 12_500 * i, 456_000_000 + 12_500 * i, '118.8']));
  assert.equal(cp.count(cp.addRun(b, { ...run, replace: true })), 3);
  assert.throws(() => cp.addRun(b, { ...run, n: 15 }));
  for (const kind in cp.MODELS) { cp.check(cp.example(+kind)); assert(!cp.warnings(cp.example(+kind)).some(w => w.includes('does not understand'))); }
  assert(cp.warnings(b)[0].includes('Bi-Directional'));
  assert.equal(cp.changes(b, b).length, 0);
});

test('every setting has an explanation', () => {
  for (const [a, b] of [[cp.WIDE, WIDE_TIPS], [cp.FIELDS, CHANNEL_TIPS], [cp.ID_LABELS, ID_TIPS]]) assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
});

test('the guide is up to date with tips.js', () => {
  const html = readFileSync(FILE, 'utf8');
  assert.equal(build(html), html, 'run: node build-guide.mjs');
});

test('damaged and foreign files are refused', () => {
  for (const at of [0, 0x42, 0x70, 0x90]) { const b = cp.example(); b[at] ^= 1; assert.throws(() => cp.check(b)); }
  assert.throws(() => cp.check(new Uint8Array(100)));
});

test('read, write, recover, and refuse the wrong repeater', async () => {
  const old = cp.example(), goal = cp.addRun(old, { tx: 451_000_000, offset: 5_000_000, step: 25_000, n: 8, tone: '118.8', replace: true }), r = new FakeRepeater(old);
  assert(cp.same(await readAll(r), old));
  await writeChanges(r, old, goal);
  assert(cp.same(r.memory, goal) && !r.open);
  const cut = new FakeRepeater(old, 3);
  await assert.rejects(writeChanges(cut, old, goal), /did not answer/);
  for (const end of [goal, old]) {
    const again = new FakeRepeater(cut.memory);
    await writeChanges(again, await readAll(again), end);
    assert(cp.same(again.memory, end));
  }
  const other = Uint8Array.from(old); other[0] ^= 1;
  assert.throws(() => blocks(other, goal), /different repeater/);
});

test('matches a proven image', { skip: !process.env.OLD }, () => {
  let b = new Uint8Array(readFileSync(process.env.OLD));
  const want = new Uint8Array(readFileSync(process.env.NEW));
  cp.check(want);
  const plan = cp.channels(want), id = cp.getId(want);
  b = cp.setCount(cp.swapChannels(b, 0, 1), 1);
  b = cp.setCount(b, plan.length);
  plan.forEach((c, i) => { b = cp.setChannel(b, i, c); });
  for (const k in cp.WIDE) b = cp.setWide(b, k, cp.WIDE[k].get(want));
  assert(cp.same(cp.setId(b, id), want));
});
