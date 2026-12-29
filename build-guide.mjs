// SPDX-License-Identifier: GPL-3.0-only
// Writes the setting explanations into the guide as plain HTML, so search engines see them. Run after editing tips.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { WIDE, FIELDS, ID_LABELS } from './public/codeplug.js';
import { WIDE_TIPS, CHANNEL_TIPS, ID_TIPS } from './public/tips.js';
export const FILE = new URL('./public/guide/index.html', import.meta.url);
export function build(html) {
  for (const [id, labels, tips] of [['wide', WIDE, WIDE_TIPS], ['channel', FIELDS, CHANNEL_TIPS], ['ident', ID_LABELS, ID_TIPS]])
    html = html.replace(new RegExp(`<dl id="${id}">.*?</dl>`, 's'), () => `<dl id="${id}">\n${Object.entries(tips).map(([k, text]) => `<dt>${labels[k].label ?? labels[k]}</dt><dd>${text}</dd>\n`).join('')}</dl>`);
  return html;
}
if (process.argv[1] === FILE.pathname.replace('public/guide/index.html', 'build-guide.mjs')) writeFileSync(FILE, build(readFileSync(FILE, 'utf8')));
