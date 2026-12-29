# Kerchunk

**https://kerchunk.acole.dev** (also at https://kerchunk.openrms.dev)

Read, edit and write a Motorola GR1225 or R1225 repeater from Chrome or Edge on a computer. No install and no server. Settings stay in the browser: the page's security policy blocks it from sending anything.

**Status: early.** The page passes its tests and a full browser run against a simulated repeater. It has not yet been used on a real one. The same messages and settings, sent by a Python script, did program a real 444-474 MHz GR1225.

## What it edits

- Channels, up to 16: frequencies, CTCSS and DCS tones, time-out, power, narrow or wide, X-Pand, number shown
- Operation mode, RPT EN button, hang time, permanent on-hook, courtesy beep, audio, speaker mute and the other mapped settings
- Morse ID

It warns about common mistakes, such as Bi-Directional mode, which can leave a single repeater receiving but never repeating.

| Models | State |
|---|---|
| M44GRC90C2AA, 444-474 MHz | Method used on a real repeater |
| The other six R1225 models, VHF and UHF | From research into Motorola's software. Not tried on a radio |

Not mapped, so left untouched: DTMF, signaling and accessory pins. M1225 mobiles and P1225 portables are not supported. Try [Radius 1225 Studio](https://github.com/Sentinal777/radius-1225-studio).

`public/guide/` covers the cable, each step, every setting and common faults. The explanations live in `public/tips.js`; run `node build-guide.mjs` after changing them.

## Safety

Use a dummy load. Keep your first backup. Every write reads the repeater first, saves a backup, shows the changes, refuses a file from another repeater, and never touches the serial number or the per-radio data. Use it at your own risk. Not made or approved by Motorola.

## Run it yourself

    python3 -m http.server -d public     # then open http://localhost:8000
    node --test                # tests, no packages needed

To host it, put the `public` folder on any static HTTPS site. This one runs on Cloudflare Workers: `npx wrangler deploy`.

## Credits

GPL-3.0-only. Message format from Radius 1225 Studio and Kamil Palkowski's `codeplug_tool`, both GPL-3.0. Memory map facts from the notes of [modern_Motorola_RSS](https://github.com/thatSFguy/modern_Motorola_RSS). That project has no license, so none of its code is used.
