# Recepty

A simple Czech recipe browser backed only by Firebase Cloud Firestore.
The app supports title/ingredient/step search, category filtering, shareable
recipe detail pages with browser-back navigation, matching image tiles, and ZIP
export. Select recipes from the list to create a printable cookbook PDF; the
PDF uses each recipe section's configured color and includes its image when
available. Choose alphabetical or category-then-alphabetical order and whether
recipes should start on odd-numbered pages. Each recipe starts on a new page;
the cookbook ends with a matching, clickable contents list. In the print dialog,
choose **Save as PDF**. Recipe links use the `#recipe/<document-id>` URL
fragment.

## Firebase setup

1. Create a Firebase project and enable **Cloud Firestore**. This version does
   not use Cloud Storage.
2. Register a Web app in Project settings and copy its config into
   `firebase-config.js`. The web config identifies the project; never put service
   account credentials in the browser.
3. Create a Firestore collection named `recipes`. Each document ID is the recipe
   filename without `.json` (for example, `americke-okurky`) and each document's
   fields are the JSON recipe fields (`title`, `general`, `sections`, `source`).
   Recipe sections may contain `ingredients`, `steps`, or both.
4. Matching images are stored in a separate `recipeImages` collection, using the
   same document ID as the recipe. The importer below creates these documents.
   The importer resizes and converts images to WebP, keeping each compressed
   image at or below 700 KiB to fit safely within Firestore's 1 MiB document
   limit.
5. Publish `firestore.rules` in the Firebase Console. It allows public reads and
   disallows client writes; use the importer below for trusted writes.

## Import recipe files

The importer reads `*.json` files and matching image files from a directory (or
an optional separate image directory). Image files need the same basename as
the JSON file. It writes recipe documents to `recipes/{id}` and image documents
to `recipeImages/{id}`; images are resized to at most 1600×1600, converted to
WebP, and compressed to 700 KiB or less. Supported inputs are JPG, PNG, WebP,
GIF, and AVIF. Animated GIFs are imported as still images. The output image
filename is `<recipe-id>.webp`.

Use Node.js 22 or later. Install dependencies and authenticate the Firebase
Admin SDK using Application Default Credentials (for example,
`gcloud auth application-default login`). Set the project ID, then run:

```sh
npm install
export FIREBASE_PROJECT_ID="your-project-id"
npm run import-recipes -- ./recipes --images ./recipe-images
```

On Windows, double-click `import-recipes.bat` in the project folder to open
PowerShell and run the importer. The PowerShell script installs dependencies,
checks Google Cloud authentication (and opens a browser to authenticate if
needed), then imports without a confirmation prompt. Existing matching Firestore
documents are overwritten. Its window remains open until you press a key.

Omit `--images ./recipe-images` if your JSONs and images share a directory. The
importer overwrites documents with matching IDs and imports only matching images.
Keep credentials outside this repository. No Cloud Storage bucket or Blaze plan
is needed for this Firestore-only approach; Firestore usage and document-size
limits still apply.

## Run and deploy

Serve this directory over HTTP (ES modules do not work from a `file://` URL):

```sh
npx serve .
```

Deploy the static files to Firebase Hosting or another static host. The
`firebase-config.js` values and Firestore rules must correspond to the Firebase
project being used.

## Data and export format

Each Firestore document uses the same structure as its JSON file. The document
ID is used as the exported filename. **Exportovat vše** downloads
`recepty.zip`, containing `recipes/<id>.json` and the matching image files in
`images/`. **Vytvořit PDF** opens the selected recipes in the browser's print
dialog; choose **Save as PDF** there to download the cookbook. Its final
contents page links directly to each recipe in the electronic PDF.
