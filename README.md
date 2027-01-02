# oracle-data

Self-updating data for [ORACLE](https://doggiedance.github.io/ORACLE/). It's published to GitHub Pages at `https://doggiedance.github.io/oracle-data/`, and nothing has to run on anyone's PC.

| Workflow | When | What |
|---|---|---|
| `prices.yml` | daily, 23:17 UTC | Pulls the day's TCGplayer prices from [TCGCSV](https://tcgcsv.com), adds them to the price history, recomputes Price Watch movers, archives the raw day as a Release asset, then updates Card Kingdom prices and the card scanner's file, and deploys. |
| `wire.yml` | every 3 h | Rebuilds the news Wire from public MTG news RSS feeds (EDHREC, MTGGoldfish, Card Kingdom, SCG, Draftsim and others) and deploys. |
| `keepalive.yml` | monthly | Touches `main` so GitHub doesn't pause the schedules after 60 quiet days. |

## Published files

```
feeds.json                 { updated, wire: [{ t, u, s, c, f, src }] }
prices/meta.json           { latest, dates[], src[] (t=TCGCSV m=MTGJSON s=Scryfall), shards }
prices/latest/<pid%256>.json   { d, p: { pid: [nMarket,nLow,nMid,nDirectLow, fMarket,fLow,fMid,fDirectLow] } }  (cents)
prices/hist/<pid%1024>.json    { pid: { n: [startIndex, ...cents], f: [...] } }   aligned to meta.dates, 0 = no data
prices/movers.json         biggest 7-day drops/climbs, singles and sealed, noise-filtered
ck/<first 2 hex of Scryfall id>.json   { d, p: { id: { n|f|e: [sell, buys at, wanted, in stock, url] } } }   Card Kingdom, cents
scan/meta.json             { file, size, date, count }   which scanner file is current
scan/cards-<date>-<hash>.bin  a 128-number fingerprint of every paper card look, for the camera scanner
suggest/index-3.json       { v, date, form, cards, leads }   which suggestion data is current (index.json: the one of ORACLE before v8.94, no longer renewed)
suggest/<v>/               cards.bin, model.json, names.txt, flow.json, picks.json, plan.bin, plans.json, s/000–127.bin, b/000–127.json (the deck briefs): what the deck suggestions know about cards and commanders
```

`pid` is the TCGplayer product id, which Scryfall exposes as `card.tcgplayer_id`. History has daily points for the last 90 days and one point per fixed 7-day bucket before that.

## History coverage

| Period | Source | Granularity |
|---|---|---|
| Oct 2021 – Jan 2022 | MTGJSON AllPrices copy saved by the Internet Archive | daily |
| Oct 2022, Jan/Mar/Dec 2023 | Scryfall bulk snapshots saved by the Internet Archive | single days |
| Mar – May 2023 | MTGJSON AllPrices copy saved by the Internet Archive | daily |
| Feb 2024 → today | TCGCSV daily archive and live API | daily (raw kept in Releases) |

The pre-2024 points were recovered once by `history-extra.mjs`. As far as I could find, no other public source has them.

## Local tools (one-time / maintenance)

```
node sync.mjs backfill      # every TCGCSV archive day → cache/days (kept forever)
node history-extra.mjs      # pre-2024 recovery → cache/extra
node sync.mjs build         # full rebuild of public/prices from all cached sources
node sync.mjs update DATE   # incremental (what the Action runs); proven identical to a full rebuild
node feeds.mjs public       # rebuild the wire
```

TCGCSV etiquette is followed: one sync a day, a custom User-Agent, 120 ms between requests, archives fetched once. Prices are TCGplayer data, shown for personal deck-building.

## Reprint radar (`reprints.mjs`)

Runs at the end of every daily `action`. Streams Scryfall's `default_cards` bulk file (gzipped JSON Lines, ~80 MB, one request)
and writes `public/reprints.json`: every card reprinted in the last 75 days or announced for an upcoming product, with the
cheapest / dearest price of its EXISTING printings. Promo-type sets are skipped. ORACLE uses it for the Reprints view,
the "Your decks" wait/buy list, the Shop chips and the card-detail note. A failure keeps the previous file.

The latest shards also carry `t: {pid: [normal m30, normal usual, foil m30, foil usual]}` — the median of days 8–30 and the
weekly-sampled median of days 31–365 — so ORACLE can read a whole deck's buy/wait state from the small shards.
Movers carry `g: 1` when the move was already under way before this week (steady), `0` for a one-week spike/crash.

## Deck suggestions (`suggest/`)

`node suggest/build.mjs` runs in the daily job and renews the data once a week, or the day after a new commander appears. It reads Scryfall's free
downloads of all cards and of the community's card tags, and the app's own page for its shelves. `model.json` holds what was learned from official
decks and ratings, `notes.txt` what each commander wants in its deck. New commanders without a note get suggestions too. If a check fails, the published data stays. After three weeks
without a refresh the job fails (once everything else is published), so that GitHub sends a mail.
`src/suggest.js` is the engine itself: ORACLE's `build.py` puts this very file into the app, so the job checks the new data with what the app runs.
The same goes for `flow/`, which decides what comes next: `econ.js` (what a card adds to a deck, for its mana), `engine.js` (what a deck runs on), `plan.js` (what the deck still needs: mana, cards, answers, its themes, its curve),
`lands.js` (the lands), `words.js` (how all that is said) and `pick.js` (the order). `flow/blend.json` is what was learned from blind ratings. The known loops come from the app's `combos-min.json`.
Only the job uses these: `reader/` and `flow/read.js` turn a card's text into abilities with numbers; `expert/` holds what was worked out once for the cards and commanders there are (plans, ratings, short lines, needs, lands, and the
facts of every card in `facts.json.gz`). New or changed cards are read by the job itself, and a commander without a plan gets a guessed one (`src/guess.cjs`). Where it all comes from: `suggest/THANKS.md`.
Raise `FORM` in `build.mjs` when the files of a version change: the next run then renews them, however fresh they are, and writes `index-<FORM>.json`. An app that reads the form before goes on with its own index.

## Card scanner (`scan/`)

ORACLE recognizes a card from the camera entirely on the device. `scan/core.js` is the recognizer; ORACLE carries an identical copy
(`<script id="card-eye">`), so **change both together**. Its two hot loops are WebAssembly, written in `scan/fast.wat`.
`scan/model.bin` is the trained projection the fingerprints are made with.

`scan/build.mjs` runs daily: it reads Scryfall's bulk file, downloads a small picture of every printing it has not seen, and publishes a
new file when there are 120 or more of them, or any at all after 6 days, so phones don't download 12 MB every day. Printings that share an
illustration share a fingerprint only if their pictures really match. The first file came from the `scan-seed` release;
`node scan/build.mjs --anew` makes one from nothing (107,000 pictures, about ten minutes).
The ordinary card back is in the file as a card of its own (`BACK` in `catalog.mjs`), so ORACLE can say that a card lies face down.

`findAll` reads a photo with any number of cards: it finds one card, then looks for its neighbors where a binder page or a table would have
them, and works out rows and columns. It returns the cards in reading order, the outlines it could not read (`unread`) and the pages
(`pages`: which card or empty pocket is where). `scan/binder.js` draws the made-up photos the test uses.

```
node scan/bench.mjs 1200 0.6 1     # one card: simulated camera shots, sleeve on. args: count, roughness, sleeve
node scan/bench-print.mjs 600 0.7  # is the exact printing right?
node scan/bench-none.mjs 200       # bare tables, playmats, cards lying face down: nothing may be taken for a card
MORE=30 node scan/bench-pile.mjs 200  # the top card of a pile (fetches 160 pictures once); MORE: extra outlines to try, as ORACLE does
node scan/bench-binder.mjs 10      # whole binder pages in one photo: straight, by hand, slanted, sideways, empty pockets, sleeves, glare, tables
node scan/read-photos.mjs <photos> # reads real photos the way ORACLE does; DRAW=folder draws what was found
```

`bench.mjs` needs the research pictures (`scan/fetch-images.mjs`, about 1 GB in `cache/`), `bench-print.mjs` and `bench-binder.mjs` the ones
`bench-pile.mjs` fetches. Retraining: `features.mjs`, `train.py`, `build-research.mjs`.
A retrained model makes every published fingerprint invalid: raise the version in `core.js` and rebuild everything.
