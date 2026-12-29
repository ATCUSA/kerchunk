// SPDX-License-Identifier: GPL-3.0-only
import * as cp from './codeplug.js';
import { WIDE_TIPS, CHANNEL_TIPS, ID_TIPS } from './tips.js';
import { SerialLink, readAll, writeChanges, blocks } from './radio.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const list = items => el('ul', {}, ...items.map(t => el('li', { textContent: t })));
const changed = (a, b) => cp.changes(a, b).map(([k, x, y]) => `${k}: ${x} → ${y}`);
const RESTART = 'Turn the repeater off for 10 seconds, turn it on and wait 30 seconds.';
let original = null, image = null, saved = null, busy = false;

function say(text, bad = false) {
  $('status').hidden = false;
  $('status').className = bad ? 'bad' : '';
  $('message').textContent = text;
  $('progress').hidden = true;
}
const progress = text => (done, all) => { say(text); Object.assign($('progress'), { hidden: false, max: all, value: done }); };

function download(data, name) {
  const stamp = new Date().toLocaleString('sv').replace(/\D/g, '').slice(0, 14);
  const a = el('a', { href: URL.createObjectURL(new Blob([data])), download: `gr1225-${name}-${stamp}.bin` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function askUser(title, body, yes) {
  $('dtitle').textContent = title;
  $('dbody').replaceChildren(...body.map(x => typeof x === 'string' ? el('p', { textContent: x }) : x));
  $('dyes').textContent = yes;
  $('dialog').showModal();
  // Answer from the button itself: Chrome delivers the dialog's close event late, or not until the next repaint.
  return new Promise(done => {
    const answer = v => { $('dialog').close(); done(v); };
    $('dyes').onclick = () => answer(true);
    $('dno').onclick = () => answer(false);
    $('dialog').oncancel = e => { e.preventDefault(); answer(false); };
  });
}

// ---- editor ----
function apply(change, input) {
  try {
    image = change(image);
    if (!busy) $('status').hidden = true;
    refresh();
    return true;
  } catch (e) { say(e.message, true); input?.focus(); return false; }
}
function control(field, get, set, label) {
  let input;
  if (field.options) {
    const now = get(), options = field.options.some(o => o[0] === now) ? field.options : [[now, 'Not understood'], ...field.options];
    input = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
  } else input = el('input', { type: typeof get() === 'boolean' ? 'checkbox' : 'text', autocomplete: 'off', spellcheck: false });
  const show = () => { if (input.type === 'checkbox') input.checked = get(); else input.value = get() ?? ''; };
  show();
  if (label) input.ariaLabel = label;
  input.onchange = () => {
    const v = input.type === 'checkbox' ? input.checked : field.options ? field.options.find(o => String(o[0]) === input.value)?.[0] : input.value.trim();
    apply(b => set(b, v), input);
    show();
  };
  return input;
}
function tip(label, text) {
  const box = el('div', { popover: 'auto', className: 'tip', textContent: text });
  const button = el('button', { type: 'button', className: 'ask', textContent: '?', ariaLabel: `About ${label}`, title: text });
  button.popoverTargetElement = box;
  return [button, box];
}
let ids = 0;
function labelled(label, help, input, about) {
  input.id = `field${ids++}`;
  const head = el('div', { className: 'head' }, el('label', { htmlFor: input.id, textContent: label }), ...tip(label, about)), check = input.type === 'checkbox';
  return el('div', { className: check ? 'field check' : 'field' }, ...(check ? [input, head] : [head, input]), ...(help ? [el('small', { textContent: help })] : []));
}

const TONE_OPTIONS = [['none', 'None'], ...cp.TONES.map(t => [t, t]), ...['N', 'I'].flatMap(p => cp.DCS.map(c => [`D${c}${p}`, `DCS ${c} ${p}`]))];
const parseMhz = text => {
  if (!/^\d{3}(\.\d{1,6})?$/.test(text)) throw Error(`Type a frequency in MHz, such as ${cp.model(image).lo + 5}.125.`);
  return Math.round(Number(text) * 1e6);
};
function channelCell(i, key) {
  const f = cp.FIELDS[key], get = () => cp.channel(image, i)[key], name = `Channel ${i + 1}: ${f.label}`;
  const set = parse => (b, v) => cp.setChannel(b, i, { [key]: parse(v) });
  if (key === 'rx' || key === 'tx') return control({}, () => get() ? cp.mhz(get()) : get() === undefined ? '?' : '', set(v => key === 'tx' && !v ? null : parseMhz(v)), name);
  if (key === 'rxTone' || key === 'txTone') return control({ options: TONE_OPTIONS }, get, set(v => v), name);
  if (key === 'timeout') return control({}, () => String(get()), set(v => v === '' ? NaN : Number(v)), name);
  return control({}, get, set(v => v), name);
}
function structure(change) { if (apply(change)) render(); }

function render() {
  $('intro').hidden = $('more').hidden = true;
  $('editor').hidden = false;
  $('about').textContent = `${cp.model(image).name}, ${cp.model(image).lo} to ${cp.model(image).hi} MHz, serial number ${cp.serial(image)}`;
  $('wide').replaceChildren(...Object.entries(cp.WIDE).map(([k, f]) => labelled(f.label, f.help, control(f, () => f.get(image), (b, v) => cp.setWide(b, k, v)), WIDE_TIPS[k])));
  $('heads').replaceChildren(el('tr', {}, el('th', { textContent: 'Channel', scope: 'col' }),
    ...Object.entries(cp.FIELDS).map(([k, f]) => el('th', { scope: 'col' }, el('div', { className: 'head' }, el('span', { textContent: f.label }), ...tip(f.label, CHANNEL_TIPS[k])))),
    el('th', { textContent: 'Order', scope: 'col' })));
  const n = cp.count(image);
  $('channels').replaceChildren(...cp.channels(image).map((_, i) => {
    const button = (text, title, disabled, change) => el('button', { className: 'quiet', textContent: text, title, ariaLabel: title, disabled, onclick: () => structure(change) });
    return el('tr', {}, el('th', { textContent: i + 1, scope: 'row' }), ...Object.keys(cp.FIELDS).map(k => el('td', {}, channelCell(i, k))),
      el('td', { className: 'moves' }, button('↑', `Move channel ${i + 1} up`, !i, b => cp.swapChannels(b, i, i - 1)), ' ',
        button('↓', `Move channel ${i + 1} down`, i === n - 1, b => cp.swapChannels(b, i, i + 1)), ' ',
        button('✕', `Remove channel ${i + 1}`, n === 1, b => cp.removeChannel(b, i))));
  }));
  const id = cp.getId(image), on = el('input', { type: 'checkbox', checked: !!id, onchange: () => structure(b => cp.setId(b, on.checked ? {} : null)) });
  const part = (key, options) => labelled(cp.ID_LABELS[key], '', control({ options }, () => cp.getId(image)[key], (b, v) => cp.setId(b, { [key]: v })), ID_TIPS[key]);
  $('ident').replaceChildren(labelled(cp.ID_LABELS.on, '', on, ID_TIPS.on), ...(id ? [
    part('text'),
    part('when', [[2, 'Only after activity'], [1, 'Always']]),
    part('minutes', [[10, 'Every 10 minutes'], [15, 'Every 15 minutes']]),
    part('pitch', cp.PITCHES.map(p => [p, `${p} Hz`])),
    part('interrupt'),
    part('muted'),
    part('strip')] : []));
  refresh();
}
function refresh() {
  const diff = changed(original, image), warn = cp.warnings(image);
  $('changes').replaceChildren(...(diff.length ? diff : ['None yet.']).map(t => el('li', { textContent: t })));
  $('undo').disabled = !diff.length;
  $('warnings').replaceChildren(...warn.map(t => el('li', { textContent: t })));
  $('warnbox').hidden = !warn.length;
  $('add').disabled = cp.count(image) >= cp.MAX_CHANNELS;
  $('raw').textContent = Array.from({ length: 40 }, (_, r) => `${cp.hex(r * 16, 3)}  ${[...image.slice(r * 16, r * 16 + 16)].map(x => cp.hex(x)).join(' ')}`).join('\n');
  buttons();
}
function buttons() {
  const serial = 'serial' in navigator;
  $('read').disabled = busy || !serial;
  $('open').disabled = $('example').disabled = busy;
  $('save').disabled = busy || !image;
  $('write').disabled = $('verify').disabled = busy || !image || !serial;
  $('editor').inert = busy;
}
function load(data) { cp.check(data); original = image = saved = data; render(); }
const unsaved = () => image && !cp.same(image, saved);
const mayReplace = async () => !unsaved() || askUser('Discard your changes?', ['Your edits have not been saved to a file.'], 'Discard them');

// ---- talking to the repeater ----
async function withRepeater(work) {
  let link, lock;
  busy = true;
  buttons();
  try {
    link = await SerialLink.open();
    lock = navigator.wakeLock?.request('screen').catch(() => null); // never waited for: it can stall
    await work(link);
  } catch (e) {
    if (e.name === 'NotFoundError') say('No cable chosen.');
    else say(e.name === 'NetworkError' || e.name === 'InvalidStateError' ? 'Could not open the cable. Close other programs using it, or check that you have permission (on Linux, the dialout or uucp group).' : e.message, true);
  } finally {
    await link?.close();
    lock?.then(l => l?.release());
    busy = false;
    buttons();
  }
}

$('read').onclick = async () => {
  if (!await mayReplace()) return;
  await withRepeater(async link => {
    const data = await readAll(link, progress('Reading. Leave everything plugged in.'));
    download(data, 'backup');
    try { load(data); } catch (e) { throw Error(`Backup saved, but it can't be edited here. ${e.message}`); }
    say('Read complete. A backup was saved to your downloads. Restart the repeater before using it.');
  });
};

$('write').onclick = async () => {
  const target = image;
  if (!await askUser('Get ready to write', ['Connect a dummy load.', RESTART, 'The page reads the repeater first and shows you what will change. Your new settings are also saved as a file.'], 'Ready')) return;
  await withRepeater(async link => {
    download(target, 'new-settings');
    saved = target;
    const now = await readAll(link, progress('Reading the repeater first.'));
    const n = blocks(now, target).length;
    if (!n) return say('The repeater already has these settings. Nothing to write.');
    download(now, 'before-write');
    let what;
    try { cp.check(now); what = [list(changed(now, target))]; } catch { what = ['The settings in the repeater are damaged, perhaps from a write that was cut off. Writing replaces them.']; }
    if (!cp.model(now)?.tried) what.push('This model has not been tried with this page yet. Its details come from research into Motorola\'s software. Keep the backup, use a dummy load and check the frequencies with a meter.');
    if (!await askUser('Write these changes?', [...what, 'Do not unplug anything or close this page while it writes.'], `Write ${n} ${n === 1 ? 'block' : 'blocks'}`)) return say('Cancelled. Nothing was written.');
    try { await writeChanges(link, now, target, progress('Writing. Do not unplug anything or close this page.')); } catch (e) {
      throw Error(`The write stopped early: ${e.message} The repeater may hold a mix of old and new settings. ${RESTART} Then press Write to repeater again.`);
    }
    original = target;
    refresh();
    say(`Written, but not checked yet. ${RESTART} Then press Verify.`);
  });
};

$('verify').onclick = () => withRepeater(async link => {
  const now = await readAll(link, progress('Checking the repeater.')), bad = now.filter((x, i) => x !== image[i]).length;
  if (bad) throw Error(`${bad} bytes in the repeater are different from the settings on this page.`);
  say('All 640 bytes match. Restart the repeater, unplug the cable and test it.');
});

// ---- files and buttons ----
$('open').onclick = async () => { if (await mayReplace()) $('file').click(); };
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  try {
    if (f.size !== cp.SIZE) throw Error(`This file has ${f.size} bytes. A repeater backup has ${cp.SIZE}.`);
    load(new Uint8Array(await f.arrayBuffer()));
    say(`Opened ${f.name}`);
  } catch (e) { say(e.message, true); }
};
$('save').onclick = () => { download(image, 'settings'); saved = image; };
$('example').onclick = () => { load(cp.example()); say('This is a made-up repeater. It can\'t be written to a real one.'); };
$('add').onclick = () => structure(b => cp.setCount(b, cp.count(b) + 1));
$('run').onclick = () => structure(b => {
  const number = (id, name, scale) => {
    const text = $(id).value.trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) throw Error(`Check the ${name}.`);
    return Math.round(Number(text) * scale);
  };
  return cp.addRun(b, { tx: parseMhz($('runTx').value.trim()), offset: number('runOffset', 'receive offset', 1e6), step: number('runStep', 'spacing', 1000),
    n: number('runCount', 'number of channels', 1), tone: $('runTone').value, replace: $('runReplace').checked });
});
$('undo').onclick = () => structure(() => original);
$('runTone').append(...TONE_OPTIONS.map(([v, t]) => el('option', { value: v, textContent: t })));
$('unsupported').hidden = 'serial' in navigator;
addEventListener('beforeunload', e => { if (busy || unsaved()) e.preventDefault(); });
buttons();
