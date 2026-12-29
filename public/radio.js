// SPDX-License-Identifier: GPL-3.0-only
// Talks to the repeater: one wire, 1200 baud, 7E2, and every sent byte echoes back.
// Message format from Radius 1225 Studio and Kamil Palkowski's codeplug_tool (GPL-3.0).
import { SIZE, BASE, HEAD_END, FOOTER, hex, same } from './codeplug.js';

// Page timers slow down in a background tab, which could stall a write. Worker timers do not.
let timer;
let sleep = ms => new Promise(done => {
  timer ??= new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(0),e.data)'])));
  timer.onmessage = done;
  timer.postMessage(ms);
});
export const setSleep = f => { sleep = f; };

const nibbles = data => data.flatMap(x => [48 + (x >> 4), 48 + (x & 15)]);
const total = data => data.reduce((a, x) => a + x, 0) & 255;

export class SerialLink {
  buffer = []; wake = null; lost = false;
  static async open() {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 1200, dataBits: 7, parity: 'even', stopBits: 2 });
    const link = new SerialLink();
    link.port = port;
    link.reader = port.readable.getReader();
    link.writer = port.writable.getWriter();
    link.pump = link.listen();
    return link;
  }
  async listen() {
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        this.buffer.push(...value);
        this.wake?.();
      }
    } catch { /* unplugged, or a framing error: reported by the next read */ }
    this.lost = true;
    this.wake?.();
  }
  clear() { this.buffer.length = 0; }
  write(data) { return this.writer.write(Uint8Array.from(data)); }
  async read(n, ms) {
    const end = Date.now() + ms;
    while (this.buffer.length < n && !this.lost && Date.now() < end)
      await new Promise(done => { const t = setTimeout(done, end - Date.now()); this.wake = () => { clearTimeout(t); done(); }; });
    if (this.lost && this.buffer.length < n) throw Error('The cable was disconnected or sent garbled data. Plug it in again, restart the repeater and retry.');
    return this.buffer.splice(0, n);
  }
  async close() {
    await this.reader.cancel().catch(() => {});
    await this.pump;
    this.reader.releaseLock();
    this.writer.releaseLock();
    await this.port.close().catch(() => {});
  }
}

async function ask(link, body, size) {
  link.clear();
  for (const v of [4, ...nibbles([...body, -total(body) & 255])]) {
    await link.write([v]);
    if ((await link.read(1, 500))[0] !== v)
      throw Error('No echo from the cable. Check that the repeater is on, the cable is in the mic jack, and the diode and joints are good.');
    await sleep(45);
  }
  const raw = await link.read(1 + 2 * size, 3000);
  if (!raw.length) throw Error('The cable works, but the repeater did not answer. Turn it off for 10 seconds, turn it on, wait 30 seconds and try again.');
  if (raw.length !== 1 + 2 * size || raw[0] !== 0x1c || raw.slice(1).some(x => x < 48 || x > 63)) throw Error('The repeater sent a garbled reply. Restart it and try again.');
  const reply = Array.from({ length: size }, (_, i) => raw[1 + 2 * i] - 48 << 4 | raw[2 + 2 * i] - 48);
  if (total(reply)) throw Error('A reply failed its checksum. Restart the repeater and try again.');
  return reply.slice(0, -1);
}

export async function readAll(link, progress = () => {}) {
  const out = new Uint8Array(SIZE);
  for (let at = 0; at < SIZE; at += 16) { // the repeater refuses 32-byte reads
    const head = [17, BASE + at >> 8, BASE + at & 255], reply = await ask(link, [0, 0x79, ...head], 23);
    if (!same(reply.slice(0, 6), [0, 0x38, ...head, 0])) throw Error(`Unexpected reply at ${hex(at, 3)}. Restart the repeater and try again.`);
    out.set(reply.slice(6), at);
    progress(at + 16, SIZE);
    await sleep(200);
  }
  return out;
}

export function blocks(now, target) {
  if (!same(now.slice(0, HEAD_END), target.slice(0, HEAD_END)) || !same(now.slice(FOOTER), target.slice(FOOTER)))
    throw Error('This file belongs to a different repeater. Nothing was written.');
  const out = [];
  for (let at = HEAD_END; at < FOOTER; at += 16) if (!same(now.slice(at, at + 16), target.slice(at, at + 16))) out.push(at);
  return out;
}

async function command(link, body) {
  if (!same(await ask(link, body, 6), [0, 0x24, 0, 0, 0])) throw Error('The repeater did not acknowledge.');
  await sleep(200);
}

/** `now` must be a fresh read. Writes only the blocks that differ. */
export async function writeChanges(link, now, target, progress = () => {}) {
  const list = blocks(now, target);
  if (!list.length) return;
  await command(link, [0, 0x21, 0, 0, 0]);
  for (const [i, at] of list.entries()) {
    await command(link, [0, 0x59, 17, BASE + at >> 8, BASE + at & 255, 0, ...target.slice(at, at + 16)]);
    progress(i + 1, list.length);
  }
  await command(link, [0, 0x23, 0, 0, 0]);
}
