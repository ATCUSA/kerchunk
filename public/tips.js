// SPDX-License-Identifier: GPL-3.0-only
// One explanation per setting, used by the ? buttons and the guide.
export const WIDE_TIPS = {
  mode: 'Uni-Directional is right for one repeater: it listens on one frequency and repeats on another. Bi-Directional is meant for two R1225s working together. A single repeater left in that mode can hear you and never repeat.',
  rptEn: 'Repeater Enable lets the front button turn repeating on and off. Its light should be on when you want it to repeat.',
  hang: 'How long it keeps transmitting after someone stops talking. 1 to 3 seconds stops it dropping between replies. Longer means more heat.',
  onHook: 'The repeater checks whether a microphone is hanging up. With nothing in the mic jack it can think the mic is in use, and the Monitor light stays on. This setting tells it the mic is always hung up. Our best guess is that it is good practice when no mic is connected.',
  beep: 'Sends a short beep when someone stops talking, so others know they can reply.',
  audio: 'Flat passes audio through mostly unchanged. EIA shapes it the standard way. If your repeater already sounds good, leave this alone.',
  mute: 'Turns off the speaker in the repeater. It does not change what goes out over the air. Leave this off while testing, so you can hear what it receives.',
  monitor: 'Starts with the receiver open, so you hear everything, including noise. Normally off.',
  unmute: 'Decides which signals must be present before the speaker opens. It matters mainly with signalling, which this page cannot edit. We have not tested the difference.',
  handset: 'For a telephone-style handset instead of a normal microphone. Leave it off without one.',
  flatDpl: 'Changes the polarity of digital tones when flat audio is used. Try it only if digital tones are not recognised by your radios.',
  board: 'Tells the repeater which add-on board is fitted inside. Most have none. The wrong choice may stop features working.',
};
export const CHANNEL_TIPS = {
  alias: 'The two-digit number shown on the front of the repeater.',
  rx: 'The frequency the repeater listens on. Your radios transmit on this one.',
  tx: 'The frequency the repeater talks on. Your radios listen on this one. Leave it blank for receive only.',
  rxTone: 'The tone your radio must send before the repeater responds. With None, any signal or noise can set it off. A missing or wrong tone looks like a broken repeater: the receive light flashes and nothing is repeated.',
  txTone: 'The tone the repeater sends. Radios can use it to stay quiet unless the signal is from your repeater. It can match the receive tone.',
  timeout: 'The longest single transmission, in seconds, from 0 to 255. It protects the repeater if a button gets stuck. 180 is a common choice. We have not tested what 0 does, so avoid it.',
  high: 'Ticked is high power, clear is low. Those are the only two choices. The actual watts are set when the radio is tuned, so use a wattmeter. Low runs cooler and is easier on a duplexer.',
  narrow: 'Ticked is 12.5 kHz spacing, clear is 20 to 30 kHz. Your radios must match, or audio will be quiet or distorted. Your licence or band plan may decide this for you.',
  xpand: 'Motorola\'s noise reducer, also called companding. It squeezes loud and quiet sounds together when sending and stretches them out when receiving. Leave it off unless every radio on the channel has compatible companding turned on. We have not tested it through a repeater.',
};
export const ID_TIPS = {
  on: 'Sends your call sign in Morse code. Check whether your licence needs it and how often.',
  text: 'Your call sign: up to 12 letters, digits or /.',
  when: 'Only after activity stays quiet when nobody is using the repeater. Always sends it on schedule all day. The repeater may also send it when it starts.',
  minutes: 'The time between IDs. The repeater offers only 10 or 15 minutes.',
  pitch: 'How high the Morse beeps sound. 1000 Hz is easy to hear without being shrill.',
  interrupt: 'When on, someone talking cuts the ID off, which may leave it incomplete. When off, it finishes.',
  muted: 'Keeps the ID out of the repeater\'s own speaker. It is still sent over the air.',
  strip: 'We believe this leaves the tone out while the ID is sent, so radios set to need a tone stay quiet. We have not confirmed it.',
};
