import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const rootDirectory = path.resolve(import.meta.dirname, "..");
const recipeDirectory = path.join(rootDirectory, "recipes");
const imageDirectory = path.join(rootDirectory, "img", "recipes");
const recipeIndexPath = path.join(rootDirectory, "recipe-index.json");
const supportedImageExtensions = new Set([".avif", ".gif", ".jpeg", ".jpg", ".png", ".webp"]);

async function main() {
  const recipeEntries = await readdir(recipeDirectory, { withFileTypes: true });
  const recipeFiles = recipeEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .sort((a, b) => a.name.localeCompare(b.name, "cs"));
  if (recipeFiles.length === 0) throw new Error(`No recipe JSON files found in ${recipeDirectory}`);

  const recipeIds = recipeFiles.map((entry) => path.basename(entry.name, ".json"));
  for (const entry of recipeFiles) {
    const recipe = JSON.parse(await readFile(path.join(recipeDirectory, entry.name), "utf8"));
    if (!recipe || typeof recipe.title !== "string" || !Array.isArray(recipe.sections)) {
      throw new Error(`${entry.name} must contain a title and sections array.`);
    }
  }

  const recipeIdSet = new Set(recipeIds);
  const imageEntries = await readdir(imageDirectory, { withFileTypes: true });
  const images = {};
  for (const entry of imageEntries) {
    if (!entry.isFile() || !supportedImageExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    const recipeId = path.parse(entry.name).name;
    if (!recipeIdSet.has(recipeId)) continue;
    if (images[recipeId]) {
      throw new Error(`More than one image matches recipe ${recipeId}.`);
    }
    images[recipeId] = entry.name;
  }

  const index = { recipes: recipeIds, images };
  await writeFile(recipeIndexPath, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  console.log(`Created recipe-index.json with ${recipeIds.length} recipes and ${Object.keys(images).length} images.`);
}

main().catch((error) => {
  console.error("Could not build recipe index:", error.message);
  process.exitCode = 1;
});
