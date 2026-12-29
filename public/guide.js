// SPDX-License-Identifier: GPL-3.0-only
import { WIDE, FIELDS, ID_LABELS } from './codeplug.js';
import { WIDE_TIPS, CHANNEL_TIPS, ID_TIPS } from './tips.js';
const fill = (id, labels, tips) => document.getElementById(id).append(...Object.entries(tips).flatMap(([k, text]) =>
  ['dt', 'dd'].map((tag, i) => Object.assign(document.createElement(tag), { textContent: i ? text : labels[k].label ?? labels[k] }))));
fill('wide', WIDE, WIDE_TIPS);
fill('channel', FIELDS, CHANNEL_TIPS);
fill('ident', ID_LABELS, ID_TIPS);
