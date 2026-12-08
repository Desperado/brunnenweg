# Brunnenweg

A small web page, in German and English, for residents of Berlin's Brunnenviertel. It helps you prepare a German waste report for two spots, the footpath behind Ramlerstraße 27 and the passage under Swinemünder Brücke, and then take it to the city's official [Ordnungsamt form](https://ordnungsamt.berlin.de/frontend/meldungNeu/wo).

Live at **https://brunnenweg.vercel.app**

This is an independent neighbourhood project. It does not send reports itself: you submit them in the city form.

## Why this exists

The shortest way from Bärbel-Bohley-Ring to Brunnenstraße and Gesundbrunnen station is a footpath that runs behind Ramlerstraße 27 and under Swinemünder Brücke. According to the [footpath campaign](https://fussweg-brunnenviertel.de/en), the path crosses private land (parcel 349) and the city's street cleaning covers public streets only. Waste gets dumped there, and the campaign asks residents to report it through the city's Ordnungsamt form.

Reporting is harder than it sounds:

- The city form is in German, and not every neighbour writes official German comfortably.
- The path has no street address. The form asks where the problem is, so a report needs wording an officer can find, such as "Fußweg hinter der Ramlerstraße 27, vom Bärbel-Bohley-Ring zur Swinemünder Brücke".
- The form has several steps and asks for the location before the text.

Brunnenweg takes care of the wording and the order, and leaves the sending to you. It covers two spots because those are the two the campaign documents: the path itself and the passage under the bridge.

## How it works

1. Pick the spot and the date, say what you saw, and add a note or photos if you like.
2. The page writes the report text in German. The English page also shows what that text says in English.
3. The review screen lists what the city form asks for, in the form's own order, each with a copy button. The form opens in a new tab.

## Why it is built this way

- **It does not submit the report for you.** You send it in the city's own form, so it reaches the office through its normal channel and this page never learns who you are.
- **The German comes from fixed choices, not from translation.** The place, the date and each waste type map to German wording written in advance, so the core of every report is correct German. Only the optional note depends on your own German or on the translator.
- **Translation happens on the device.** A note can say where and when you walk, and sending it to a translation service would undo the point of having no backend. The price is a one-off download of about 28 MB and a small model that can get waste vocabulary wrong, which is one more reason the fixed choices come first.
- **Location only suggests.** "Use my location" preselects one of the two spots and asks you to confirm it. The report names the place in words and never contains coordinates.
- **The city form opens in a new tab.** Its first step asks for the location and a later one for the text, so this page stays open beside it and each value has its own copy button.
- **No framework.** The page is plain HTML, CSS and JavaScript modules with one dependency, the translator. The build only fills in the two languages and fetches the model, so the source stays easy to read and to adapt for another street.

## Privacy

Everything runs in the browser. There is no backend, no account and no analytics, and the page loads nothing from other sites.

- The draft and its photos stay in the tab's session storage and can be cleared at any time. Two preferences, the language and automatic location, are kept in local storage.
- "Use my location" compares your position with the two spots on the device. The position is not stored or sent.
- Photos are re-encoded as smaller JPEGs, which drops their GPS tags.
- An English note can be translated to German on the device. The translator and its model, about 28 MB, are served from this site and only downloaded when you ask for a translation.
- A service worker keeps the form usable offline.

## Development

Needs Node.js 18 or newer: the build uses the built-in `fetch`, and the tests use `node --test`.

```sh
npm install
npm run build                          # renders dist/ and fetches the translation model
npm test
python3 -m http.server -d dist 4173    # then open http://127.0.0.1:4173/
```

The first build downloads about 22 MB of model files from Mozilla's CDN and checks them against the SHA-256 digests in `translation/files.json`. Later builds reuse the copies already in `dist/`.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Page template. `{{key}}` placeholders are filled in once per language. |
| `locales/` | All visible text, one file per language. The build fails if the template uses a key that a language lacks. |
| `app.js` | The form, the saved draft, the report text and the review screen. |
| `location.mjs` | Decides which spot a device position belongs to. Covered by `test/`. |
| `photo.js` | Photo import, JPEG re-encoding and sharing. |
| `note-helper.js` | On-device translation of the note. |
| `sw.js` | Offline cache. The build inserts the file list and a content hash. |
| `build.mjs` | Builds `dist/`. |
| `translation/` | Model file list with digests, plus the translator's licence and notice. |
| `vercel.json` | Hosting configuration. |

## Deployment

The site is hosted on Vercel. `vercel deploy --prod` builds with `node build.mjs` and serves `dist/`. The `.vercel/` link folder is not committed, so run `vercel link` first on a new machine. Pushing to GitHub does not deploy.

## Credits

Translation uses the [Bergamot translator](https://github.com/browsermt/bergamot-translator) and Mozilla's English–German model, both under the Mozilla Public License 2.0. See `translation/NOTICE.txt`.

Related: the footpath campaign at https://fussweg-brunnenviertel.de/
