import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import sharp from "sharp";

const maxImageBytes = 700 * 1024;

function parseArgs(args) {
  let recipeDirectory;
  let imageDirectory;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--images") imageDirectory = args[++index];
    else if (!recipeDirectory) recipeDirectory = args[index];
    else throw new Error(`Unexpected argument: ${args[index]}`);
  }
  if (!recipeDirectory || (args.includes("--images") && !imageDirectory)) {
    throw new Error("Usage: node scripts/import-recipes.js <recipe-directory> [--images <image-directory>]");
  }
  return {
    recipeDirectory: path.resolve(recipeDirectory),
    imageDirectory: path.resolve(imageDirectory ?? recipeDirectory),
  };
}

function validateRecipe(recipe, fileName) {
  if (!recipe || typeof recipe.title !== "string" || !Array.isArray(recipe.sections)) {
    throw new Error(`${fileName} must contain a title and a sections array.`);
  }
  if (recipe.sections.some((section) => (
    !section || typeof section.name !== "string"
    || (section.ingredients !== undefined && !Array.isArray(section.ingredients))
    || (section.steps !== undefined && !Array.isArray(section.steps))
  ))) {
    throw new Error(`${fileName} has an invalid section. Each section needs a name and may have ingredients and/or steps arrays.`);
  }
}

function isSupportedImage(fileName) {
  return [".avif", ".gif", ".jpeg", ".jpg", ".png", ".webp"]
    .includes(path.extname(fileName).toLowerCase());
}

async function compressImage(imagePath, imageName) {
  let maxDimension = 1600;
  let quality = 82;

  while (true) {
    const imageBytes = await sharp(imagePath)
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 5 })
      .toBuffer();

    if (imageBytes.byteLength <= maxImageBytes) return imageBytes;
    if (quality > 50) {
      quality = Math.max(50, quality - 8);
    } else if (maxDimension > 384) {
      maxDimension = Math.round(maxDimension * 0.8);
      quality = 82;
    } else {
      throw new Error(`Could not compress ${imageName} below 700 KiB.`);
    }
  }
}

async function main() {
  const { recipeDirectory, imageDirectory } = parseArgs(process.argv.slice(2));
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error("Set FIREBASE_PROJECT_ID before importing.");
  }

  initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  const db = getFirestore();
  const entries = await readdir(recipeDirectory, { withFileTypes: true });
  const recipeFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".json"));
  if (recipeFiles.length === 0) throw new Error(`No JSON recipe files found in ${recipeDirectory}`);

  const imageEntries = await readdir(imageDirectory, { withFileTypes: true });
  const imageByBaseName = new Map(
    imageEntries
      .filter((entry) => entry.isFile() && isSupportedImage(entry.name))
      .map((entry) => [path.parse(entry.name).name, entry.name]),
  );
  const totalImages = recipeFiles.filter(({ name }) => (
    imageByBaseName.has(path.basename(name, ".json"))
  )).length;
  const batchSize = 4;
  let imagesProcessed = 0;
  for (let offset = 0; offset < recipeFiles.length; offset += batchSize) {
    const batch = db.batch();
    const slice = recipeFiles.slice(offset, offset + batchSize);
    const recipes = await Promise.all(slice.map(async ({ name }) => {
      const raw = await readFile(path.join(recipeDirectory, name), "utf8");
      const recipe = JSON.parse(raw);
      validateRecipe(recipe, name);
      const id = path.basename(name, ".json");
      const imageName = imageByBaseName.get(id);
      if (!imageName) return { id, recipe };

      const imagePath = path.join(imageDirectory, imageName);
      const imageBytes = await compressImage(imagePath, imageName);
      return {
        id,
        recipe,
        compressedSizeBytes: imageBytes.byteLength,
        image: {
          fileName: `${id}.webp`,
          contentType: "image/webp",
          data: imageBytes.toString("base64"),
        },
      };
    }));
    recipes.forEach(({ id, recipe, image }) => {
      batch.set(db.collection("recipes").doc(id), recipe);
      if (image) batch.set(db.collection("recipeImages").doc(id), image);
    });
    await batch.commit();

    const processed = Math.min(offset + slice.length, recipeFiles.length);
    imagesProcessed += recipes.filter(({ image }) => image).length;
    recipes.forEach(({ id, compressedSizeBytes }) => {
      if (compressedSizeBytes) console.log(`Compressed ${id}: ${(compressedSizeBytes / 1024).toFixed(0)} KiB (WebP).`);
    });
    console.log(`Progress: ${processed}/${recipeFiles.length} recipe files and ${imagesProcessed}/${totalImages} images.`);
  }
}

main().catch((error) => {
  console.error("Recipe import failed:", error.message);
  process.exitCode = 1;
});
