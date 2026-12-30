'use strict';

// Seconds of quiet before the first bell, which is minute 0.
// tools/make_audio.py builds the track with the same number.
const SETTLE = 10;
const HOLD_MS = 800; // Matches the fill animation in style.css.
const TRACK = 'audio/sit-v1.mp3.gz';

const $ = id => document.getElementById(id);
const audio = $('bells');

let state = 'idle'; // idle | running | paused | done
let wakeLock = null;

// The whole sit is one file, held in memory before Start is offered, so losing
// signal mid-sit can't stop the bells. Every bell is inside it, so no timer of
// ours has to run while the phone is locked.
let loading = false;

async function loadTrack() {
  if (loading) return;
  loading = true;
  $('start').textContent = 'Start';
  // Kept in the same cache as sw.js uses, and only ever downloaded once: the
  // name changes if the track does.
  const cache = await self.caches?.open('meditation-timer');
  try {
    let response = await cache?.match(TRACK);
    if (!response) {
      response = await fetch(TRACK);
      if (!response.ok) throw new Error(`${TRACK}: ${response.status}`);
      await cache?.put(TRACK, response.clone());
    }
    let blob = await response.blob();
    // Stored gzipped. Some servers unpack it on the way, so look before unpacking.
    const [first, second] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (first === 0x1f && second === 0x8b) {
      const unpacked = blob.stream().pipeThrough(new DecompressionStream('gzip'));
      blob = await new Response(unpacked).blob();
    }
    audio.src = URL.createObjectURL(new Blob([blob], { type: 'audio/mpeg' }));
  } catch (error) {
    console.error(error);
    await cache?.delete(TRACK); // A damaged copy mustn't be used again.
    $('start').textContent = 'Try again';
  }
  loading = false;
}

async function showData() {
  const bytes = await downloads.read();
  setText('data', `Works offline · ${Math.round(bytes / 1000)} kB downloaded today`);
}

// Read from the track's own position, so it always agrees with the bells and
// leaves out any time spent paused.
const minutesSat = () => Math.max(0, Math.floor((audio.currentTime - SETTLE) / 60));

function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function render() {
  setText('minutes', String(minutesSat()));
  let status = '';
  if (state === 'paused') status = 'Paused';
  else if (audio.currentTime < SETTLE) {
    // Counts down so that silence at zero shows the sound is off.
    status = `First bell in ${Math.ceil(SETTLE - audio.currentTime)}`;
  }
  setText('status', status);
}

function show(next) {
  state = next;
  const view = next === 'running' || next === 'paused' ? 'sit' : next;
  for (const id of ['idle', 'sit', 'done']) $(id).hidden = id !== view;
  $('pause').hidden = next === 'paused';
  $('resume').hidden = next !== 'paused';
  render();
}

// Keeps the screen on while a sit is running. The bells don't depend on it.
async function keepAwake() {
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (state !== 'running') return void lock.release();
    wakeLock?.release();
    wakeLock = lock;
  } catch {
    // The phone refused, so the screen may sleep. The bells carry on anyway.
  }
}

function allowSleep() {
  wakeLock?.release();
  wakeLock = null;
}

function start() {
  audio.currentTime = 0;
  audio.play().catch(error => console.error(error));
}

function finish() {
  if (state !== 'running' && state !== 'paused') return;
  const minutes = minutesSat();
  $('total').textContent = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  // A phone can briefly pair this script with an older saved page that has no
  // share button, and that must never break Stop.
  if ($('share')) setText('share', 'Share this app');
  show(minutes ? 'done' : 'idle');
  allowSleep();
  audio.pause();
  audio.currentTime = 0;
}

// The screen follows the track, so pausing from the lock screen, a phone call
// or unplugged headphones shows up too.
audio.addEventListener('play', () => {
  show('running');
  keepAwake();
});
audio.addEventListener('pause', () => {
  if (state !== 'running' || audio.ended) return;
  show('paused');
  allowSleep();
});
audio.addEventListener('timeupdate', () => {
  if (state === 'running') render();
});
audio.addEventListener('ended', finish); // The three hours are up.

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state === 'running') keepAwake();
});

// A stray touch mustn't silence the bells, so Pause and Stop need a held press.
function holdButton(button, action) {
  let timer;
  const cancel = () => {
    clearTimeout(timer);
    button.classList.remove('holding');
  };
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    cancel();
    button.classList.add('holding');
    timer = setTimeout(() => {
      cancel();
      action();
    }, HOLD_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    button.addEventListener(type, cancel);
  }
  button.addEventListener('contextmenu', event => event.preventDefault());
  // Keyboards and screen readers click without pressing (detail is 0), and
  // can't brush a button by accident.
  button.addEventListener('click', event => {
    if (event.detail === 0) action();
  });
}

holdButton($('pause'), () => audio.pause());
holdButton($('stop'), finish);
$('start').addEventListener('click', () => (audio.src ? start() : loadTrack()));
$('resume').addEventListener('click', () => audio.play());
$('again').addEventListener('click', () => show('idle'));
$('share')?.addEventListener('click', async () => {
  const url = new URL('./', location.href).href;
  try {
    if (navigator.share) return await navigator.share({ title: 'Meditation Timer', url });
    await navigator.clipboard.writeText(url); // Some computers have no share menu.
    setText('share', 'Link copied');
  } catch {
    // The share menu was closed without sharing.
  }
});

if ('mediaSession' in navigator) {
  navigator.mediaSession.metadata = new MediaMetadata({
    title: 'Meditation Timer',
    artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
  });
  // Dragging the lock screen's seek bar would shift every bell, so ignore it.
  for (const action of ['seekbackward', 'seekforward', 'seekto']) {
    try {
      navigator.mediaSession.setActionHandler(action, () => {});
    } catch {
      // This browser doesn't offer that control.
    }
  }
}

downloads.onChange = showData;
showData();

// Registered after the track has arrived, so it isn't downloaded twice.
loadTrack().then(() => navigator.serviceWorker?.register('sw.js'));

// On Android, Install opens the browser's own install prompt. Without one (on a
// computer or iPhone, say) the link goes to the instructions page as usual.
let installPrompt = null;
addEventListener('beforeinstallprompt', event => {
  if (!/Android/i.test(navigator.userAgent)) return;
  event.preventDefault();
  installPrompt = event;
});
document.querySelector('a.install').addEventListener('click', event => {
  if (!installPrompt) return;
  event.preventDefault();
  installPrompt.prompt();
  installPrompt = null; // The browser allows each prompt to be shown only once.
});
