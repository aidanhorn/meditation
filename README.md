# Meditation Timer

A bell every ten minutes, once, then twice, so you can sit for as long as you
like and still know the time. For <https://meditation.aidanhorn.co.za>.

## Behaviour

- Start gives 10 seconds to settle, then one bell marks minute 0.
- One bell at 10 minutes, two at 20, one at 30, two at 40, and so on. The bells
  on each hour are deeper. It stops after 3 hours.
- The bells carry on with the phone locked. Time spent paused doesn't count.
- The screen stays on during a sit: black, with the minutes in faint digits.
- Pause and Stop need a press and hold. Stopping shows the minutes sat.
- It installs to the home screen and works offline.
- No accounts. Google Tag Manager (`GTM-MKG87JQM`) is loaded on the live
  address only, for Google Analytics, so visitor data is collected there.

## How it works

The whole sit is one 3-hour audio file built ahead of time (about 560 kB to
download), played like music. No timer code has to run while the phone is
locked, which is when a web page's timers are unreliable.

## Working on it

```bash
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://localhost:8765
```

```bash
python3 tools/make_audio.py    # rebuild the track; bell shapes are at the top
python3 tools/check_audio.py   # check every bell against the behaviour above
python3 tools/make_icons.py
```

The audio tools need numpy and GStreamer's `lamemp3enc`.

Phones keep a copy of the app and refresh it in the background, so a change
shows the second time it is opened.
