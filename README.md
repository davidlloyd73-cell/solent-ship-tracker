# Solent Ship Tracker

A live map of the container ships and cruise liners going in and out of
Southampton, worked out
from the point of view of **Marine Drive, West Wittering** — so it tells you
not just where a ship is, but whether you could actually see it from the
window, and which way to look.

No build step, no server, no account needed beyond a free AIS key. It's plain
HTML, CSS and JavaScript, the same as the bridge dashboard.

---

## What it shows

**In view now** — ships that are above the horizon and not hidden behind the
Isle of Wight, nearest first. Each one gives a compass bearing, so you can
stand at the window and look the right way, plus how much of the ship is
showing (a ship 20 miles out is "hull down": you see the boxes, not the hull).

**Due into Southampton** — ships heading up the Solent, soonest first. The time
is our own estimate, worked out from where the ship is now and how fast it's
going, measured along the buoyed channel round the Nab rather than in a
straight line over the Island.

**Alongside & outbound** — what's on the berth at Southampton, and what's
already on its way back out.

The map shades the patch of sea you can actually see, which is smaller than
you'd think — the Island blocks a wide sector to the south-west.

---

## Getting it running

### 1. Get a free AIS key

Ships broadcast their position over AIS, and **aisstream.io** relays it free.

1. Go to **https://aisstream.io/authenticate** and sign up.
2. Create an API key and copy it.

There's no cost and no card. The free tier is ample for one bay.

### 2. Open the page

Because it's just files, you can open `index.html` straight from disk in most
browsers. If your browser is fussy about local files, serve it instead:

```
cd solent-ship-tracker
python3 -m http.server 8000
```

then visit **http://localhost:8000**.

### 3. Paste the key in

Click **Settings**, paste the key, press **Go live**.

The key is kept in your browser's local storage and is sent only to
aisstream.io. **It is never committed to this repository**, so it's safe to
share the repo without sharing your key. Anyone else who opens the page puts
in their own.

Until you add a key, the page runs on **invented demonstration ships** so you
can see how it behaves. There's a banner across the top whenever it's doing
that — a made-up ship you believed was real would be worse than no ship at all.

---

## Tuning it for the house

Two settings are worth getting right, both in **Settings** on the page (and
permanently in `js/config.js`).

**Height of your eye above the sea.** This is the big one. It decides how far
away the horizon is, and therefore which ships count as visible. On the beach
it's about 2 m and the horizon is 3 miles off; from an upstairs window at
about 9 m it's 6.2 miles, and a tall container ship shows above it from 22
miles away. Guessing this too high will list ships you can't actually see.

**Where the house is.** `viewpoint` in `js/config.js` is set to roughly the
middle of Marine Drive. If the bearings feel consistently a degree or two off,
nudge the latitude and longitude — a hundred metres is enough to matter for
close ships.

Everything else lives in `js/config.js` too, commented: the patch of sea we
listen to, the coastline used to work out what's hidden behind what, and the
lists of container lines, cruise lines and local ferries we recognise by name.

---

## What it can't do

Worth knowing before you rely on it.

**It isn't a port timetable.** Everything here comes from what ships broadcast
about themselves. There's no official schedule feed behind it. A ship appears
in "Due into Southampton" once it's within range of a shore AIS receiver and
has typed Southampton into its destination field — typically a few hours out,
not days. For a proper published schedule you'd need a feed from ABP or DP
World, or a paid service like MarineTraffic's API.

**Destinations and ETAs are typed in by hand on the bridge**, and are often
stale or blank. That's why the app works out its own ETA from the ship's
position and speed and shows that instead — but the destination field is still
what tells us a ship is coming at all.

**AIS can't tell you what sort of ship it is.** Cargo ships all broadcast the
same 70-79 type band whether they're stacked with boxes, full of grain or
carrying cars; passenger ships all broadcast 60-69, which lumps the Queen Mary
2 in with the Ryde hovercraft. So the type gets us to the right band and the
name does the rest — MSC, Maersk and ONE for the box boats; Cunard, P&O,
Princess and "… of the Seas" for the liners; Wightlink, Red Funnel and
Brittany Ferries for the boats that cross all day.

The ship's own type is what keeps these apart: `MSC AMBITION` is a container
ship and `MSC VIRTUOSA` is a cruise ship, and only the broadcast type
distinguishes them. Where the name settles nothing, a ship is tagged `likely`
or `possible` rather than guessed at. Ferries and everything else are hidden
by default — tick them in Settings when you want the full picture.

**Visibility is geometry, not weather.** It assumes a clear day. It accounts
for the earth's curve, the usual bending of light through the atmosphere, the
height of your eye and the estimated height of the ship, and it knows the
Island and Hayling are in the way. It has no idea whether it's foggy.

**Not for navigation.** Obviously.

---

## How it's put together

| File | What it does |
| --- | --- |
| `index.html` | The page |
| `styles.css` | The look |
| `js/config.js` | Everything you might want to change |
| `js/geo.js` | Distances, bearings, horizon maths |
| `js/visibility.js` | Whether a ship can be seen from the house |
| `js/classify.js` | Container ship, cruise ship, ferry or something else |
| `js/fleet.js` | What we currently believe about every ship, and ETAs |
| `js/ais.js` | The live feed from aisstream.io |
| `js/demo.js` | Invented ships, for before you have a key |
| `js/map.js` | The chart and the markers |
| `js/ui.js` | The three lists |
| `js/app.js` | Wiring |
| `vendor/leaflet/` | The mapping library, kept locally so the page works even if a CDN doesn't |

Map tiles come from OpenStreetMap and need an internet connection; if they
can't load, the lists carry on working without them.
