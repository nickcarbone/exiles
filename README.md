# Exiles

A player for radio and television stations that are banned, blocked or jammed at home and broadcast from abroad, with a companion page on who pays for them, what was done to them and how to hear them off the air. Two static pages, no dependencies, Node 18 or newer.

```
data/stations.json           one object per outlet: facts, sources and stream addresses
data/channels.json           what the player shows, in page order; points at stations.json
data/latest.json             newest programme file for stations whose file names can't be predicted
data/essay.html              the essay
data/guide.html              "How to hear them"
data/timeline.json           dates
data/excluded.json           what was left out, and why
data/season.json             current shortwave season
data/changelog.json          shown on the page
player.template.html         the player: layout, CSS, script
story.template.html          the companion page
build.mjs                    data + templates -> index.html and story.html
index.html, story.html       generated; never edit them by hand
scripts/check-streams.mjs    probes every stream and programme file
scripts/refresh-latest.mjs   updates data/latest.json
```

## Build

```
node build.mjs
```

It needs no network and no install. It stops with a list of problems if a station lacks `funder_note`, `verified`, `sources`, or either `restrictions` or a `restriction_note`; if a playable stream isn't `https`; if a source is Wikipedia; if a channel points at a station or stream that isn't there; if a link between the two pages is dead; or if the copy uses a word the house style rules out.

Publishing: turn on GitHub Pages for the `main` branch, root folder.

## Add a channel to the player

The station must be in `data/stations.json` first. Then add an object to `data/channels.json`:

- `id`, `station` (its id in `stations.json`), `to` (a destination listed in `build.mjs`) and `line`, one plain sentence.
- `radio`: a list of `label`s of streams in the station's `hear`. `tv`: one such label.
- `youtube`: `channel`, the `UC…` id. Take it from the link on the station's own site; look-alike names are common. Add `live: true` only for a channel that streams continuously.
- `programme`: for stations that publish a dated file. `url` with `{YYYY}`, `{MM}`, `{DD}` and `{T}`, a list of `times`, newest first, and `ahead`, the hours before broadcast at which files appear. The player steps back up to a week to find one.
- Optional: `name`, `native` with its language code in `script`, `languages`, `page`, and `act`, the index of the restriction to show.

Look at the picture and listen before adding a stream. RFE/RL and Voice of America share feeds between services, and some carry only a title card or a repeated identification.

## Add a station

1. Copy an existing object in `data/stations.json` and give it a new `id`.
2. Fill in every field. `group` is `desk` or `comparison`; `region` must be one listed in `build.mjs`.
3. For each restriction, name the `instrument`, who used it (`by`), the `date` and a `source`. If you found none, leave `restrictions` empty and say so in `restriction_note`.
4. `funder_note` is one plain sentence on who pays and any tie to a state, party or movement.
5. In `hear`, only `hls` and `audio` can be used by the player, and only over `https`. Take stream addresses from the station's own player. Give `shortwave` and `satellite` entries a `detail` and their own `verified` date.
6. For shortwave, add `slots` (`khz`, `utc` as `HH:MM–HH:MM`, `site`, optional `days` with Sunday as 0). These draw the frequency strip and the schedule table.
7. Run `node build.mjs`, then `node scripts/check-streams.mjs`.

Instruments: `licence`, `accreditation`, `block`, `jam`, `criminal`, `undesirable`, `extremist`, `terrorist`, `hostile`, `cooperation-ban`, `assets`, `closure`, `carriage`, `ban`, `other`.

## Re-verify an entry

Open every source on the card, the station's own site and its player. Correct the data, set `verified` to today's date, rebuild and commit the data and both pages. The "Desk verified" line at the top of the page is worked out from the `verified` dates: one date if they all match, a range if they don't. There is nothing else to update.

Set `refuses_robots: true` on a page link that turns away automated visits, so that the checker skips it.

## Twice a year: shortwave

Schedules change on the last Sundays of March and October. Compare every `slots` entry with [HFCC](http://www.hfcc.org/data/) and [EiBi](http://www.eibispace.de/), update the `detail` text and `verified` dates, then change `data/season.json`. Until you do, the page shows a warning above the schedule once the season has ended.

## Stream check

```
node scripts/check-streams.mjs           # streams and programme files
node scripts/check-streams.mjs --pages   # also station pages
```

It writes `stream-report.md` and exits 1 if anything fails three times. The workflow runs on Mondays at 11:17 UTC, adds station pages in the first week of each month, and opens, updates or closes one issue labelled `stream-check`. GitHub runs it from its own network, so a stream limited to certain countries can fail there and still work elsewhere. It can tell that a stream answers, not that the right programme is on it.

A second workflow runs `scripts/refresh-latest.mjs` daily and commits to `main` if Free North Korea Radio has posted a new programme.

## Privacy

Opening either page contacts only its own host. Radio, TV and Programme buttons contact the station's server and, where the browser can't play the stream itself, load hls.js 1.7.5 from jsDelivr with an integrity check. YouTube buttons load `youtube-nocookie.com` in a frame, and only when pressed. Two values are kept on the reader's device, the last station and the volume, and a button at the foot of the player erases them.
