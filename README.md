# Recepty

A static Czech recipe browser. The web app loads recipe JSON files and images
from this Git repository; it does not connect to Firebase or Firestore. It
supports title/ingredient/step search, category filtering, shareable recipe
detail pages with browser-back navigation, matching image tiles, and ZIP
export. Select recipes to create a printable cookbook PDF with colored sections,
optional odd-page starts, alphabetical or category sorting, and a clickable
contents list. In the print dialog, choose **Save as PDF**.

## Recipe and image files

- Store recipes as `recipes/<id>.json`.
- Store matching recipe images in `recipe-images/` using the recipe ID as the
  image filename (for example, `recipe-images/lisko-orechove-beze-s-mascarpone.jpg`).
- The welcome image is `img/title.jpg`.

The browser cannot list files in a static directory, so `recipe-index.json`
contains the recipe IDs and image filenames. The GitHub Pages workflow
generates this file automatically during deployment; adding or removing a
recipe or image only requires pushing the changed files.

To run the app locally, rebuild the index with Node.js 22 or later:

```sh
npm run build-recipe-index
```

The legacy `import-recipes` script can still upload repository files to
Firestore, but it is optional and is not used by the web app.

## Run and deploy

Serve this directory over HTTP (ES modules do not work from a `file://` URL):

```sh
npx serve .
```

GitHub Actions deploys the static app to GitHub Pages on every push to `main`.
No Firebase configuration or Firestore rules are needed by the web app.

## Data and export format

Each recipe's filename without `.json` is its ID. **Exportovat vše** downloads
`recepty.zip`, containing `recipes/<id>.json` and available matching images in
`images/`. **Vytvořit PDF** opens the selected recipes in the browser's print
dialog; choose **Save as PDF** there to download the cookbook. Its final
contents page links directly to each recipe in the electronic PDF.
