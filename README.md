# Recepty

A static Czech recipe browser. The web app loads recipe JSON files and images
from this Git repository; it does not connect to Firebase or Firestore. It
supports title/ingredient/step search, category filtering, shareable recipe
detail pages with browser-back navigation, matching image tiles, and ZIP
export. Select recipes on the home page to download a cookbook PDF directly,
without opening a print window. It includes colored sections, an illustrated
title page, numbered pages, optional odd-page starts, alphabetical or category
sorting, and a clickable contents list with page numbers. Individual recipe
pages offer a PDF of that recipe without a cover or contents page, plus an
archive containing only that recipe and its image when available. The
question-mark button in the header opens a compact help panel describing
search, PDF, and export features.
On mobile recipe pages, the cooking-mode checkbox can keep the screen awake
when the browser supports the Screen Wake Lock API and the site is served over
HTTPS.

## Recipe and image files

- Store recipes as `recipes/<id>.json`.
- Store a known recipe author as `general.author`; omit it when the author is
  unknown. The author is shown with the recipe's general information and is
  included in search.
- Store matching recipe images in `img/recipes/` using the recipe ID as the
  image filename (for example, `img/recipes/lisko-orechove-beze-s-mascarpone.jpg`).
- Category fallback illustrations for recipe tiles are stored in `img/default/`.
- The welcome image is `img/title.jpg`.

The browser cannot list files in a static directory, so `recipe-index.json`
contains the recipe IDs and image filenames. The GitHub Pages workflow also
pre-renders recipe pages for fast cookbook PDF generation. Adding or removing a
recipe or image only requires pushing the changed files.

To build the app locally, use Node.js 22 or later and install Chromium for
Playwright:

```sh
npm ci
npx playwright install chromium
npm run build
```

## Run and deploy

Serve this directory over HTTP (ES modules do not work from a `file://` URL):

```sh
npx serve .
```

GitHub Actions deploys the static app to GitHub Pages on every push to `main`.
No Firebase configuration or Firestore rules are needed by the web app.

## Data and export format

Each recipe's filename without `.json` is its ID. The home-page
**Exportovat vše** downloads `recepty.zip`, containing
`recipes/<id>.json` and available matching images in `images/`. The home page
also offers the cookbook PDF options. Recipe pages offer **Exportovat recept**
for a ZIP containing only that recipe, and **Vytvořit PDF** for a PDF of only
the displayed recipe.
