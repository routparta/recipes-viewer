import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { renderCookbookDocument } from "../cookbook.js";

const rootDirectory = path.resolve(import.meta.dirname, "..");
const outputDirectory = path.resolve(process.argv[2] ?? rootDirectory);
const pageDirectory = path.join(outputDirectory, "cookbook-pages");
const recipeIndexPath = path.join(rootDirectory, "recipe-index.json");
const paginationScriptUrl = "https://unpkg.com/pagedjs@0.5.0/dist/paged.polyfill.js";
const contentTypes = {
  ".avif": "image/avif",
  ".css": "text/css",
  ".gif": "image/gif",
  ".html": "text/html",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

function createStaticServer() {
  return createServer(async (request, response) => {
    try {
      const requestPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const filePath = path.resolve(rootDirectory, `.${requestPath}`);
      if (!filePath.startsWith(`${rootDirectory}${path.sep}`)) {
        response.writeHead(403).end();
        return;
      }

      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      });
      createReadStream(filePath).pipe(response);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") {
        response.writeHead(404).end();
        return;
      }
      console.error("Could not serve a cookbook render asset:", error);
      response.writeHead(500).end();
    }
  });
}

async function main() {
  const index = JSON.parse(await readFile(recipeIndexPath, "utf8"));
  if (!index || !Array.isArray(index.recipes) || !index.images || typeof index.images !== "object") {
    throw new Error("Recipe index has an invalid format.");
  }
  await mkdir(outputDirectory, { recursive: true });
  await mkdir(pageDirectory, { recursive: true });

  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  let browser;
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Could not start the recipe asset server.");
    const baseUrl = `http://127.0.0.1:${address.port}/`;
    const recipes = await Promise.all(index.recipes.map(async (id) => ({
      id,
      data: JSON.parse(await readFile(path.join(rootDirectory, "recipes", `${id}.json`), "utf8")),
    })));
    const images = recipes.map(({ id }) => {
      const fileName = index.images[id];
      return fileName
        ? { url: new URL(`img/recipes/${encodeURIComponent(fileName)}`, baseUrl).href }
        : null;
    });
    const documentHtml = renderCookbookDocument(
      recipes,
      images,
      "alphabetical",
      false,
      new URL("img/title.jpg", baseUrl).href,
      { includeCover: true, includeContents: false, numberPages: false },
    );

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 794, height: 1123 },
      deviceScaleFactor: 1.5,
    });
    const page = await context.newPage();
    await page.goto(new URL("recipe-index.json", baseUrl).href);
    await page.setContent(documentHtml, { waitUntil: "load" });
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.images, (image) => image.decode()));
      await document.fonts.ready;
      window.PagedConfig = { auto: false };
    });
    await page.addScriptTag({ url: paginationScriptUrl });
    const previewType = await page.evaluate(() => typeof window.PagedPolyfill?.preview);
    if (previewType !== "function") {
      throw new Error("Print pagination library did not initialize.");
    }
    await page.evaluate(() => window.PagedPolyfill.preview());

    const pagedPages = page.locator(".pagedjs_page");
    const pageCount = await pagedPages.count();
    if (pageCount === 0) throw new Error("Recipe pagination did not produce any pages.");

    const pageImages = Object.fromEntries(index.recipes.map((id) => [id, []]));
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const pagedPage = pagedPages.nth(pageIndex);
      const recipeId = await pagedPage.locator("[data-recipe-id]").first().getAttribute("data-recipe-id")
        .catch(() => null);
      if (!recipeId) {
        const pageText = (await pagedPage.innerText()).trim();
        const pageClass = await pagedPage.getAttribute("class") || "";
        if (pageIndex === 0 && pageClass.includes("pagedjs_first_page") && pageText.includes("KUCHAŘKA")) {
          continue;
        }
        if (pageClass.includes("pagedjs_blank_page")) continue;
        throw new Error(`Could not identify the recipe for rendered page ${pageIndex + 1}.`);
      }
      if (!Object.hasOwn(pageImages, recipeId)) {
        throw new Error(`Rendered page contains unknown recipe ${recipeId}.`);
      }

      const recipeNumber = index.recipes.indexOf(recipeId) + 1;
      const imageNumber = pageImages[recipeId].length + 1;
      const fileName = `${String(recipeNumber).padStart(3, "0")}-${String(imageNumber).padStart(3, "0")}.jpg`;
      const assetPath = path.join(pageDirectory, fileName);
      await pagedPage.screenshot({ path: assetPath, type: "jpeg", quality: 85 });
      pageImages[recipeId].push(`cookbook-pages/${fileName}`);
    }

    const missingRecipe = index.recipes.find((id) => pageImages[id].length === 0);
    if (missingRecipe) throw new Error(`Recipe ${missingRecipe} did not produce any pages.`);

    await writeFile(
      path.join(outputDirectory, "cookbook-pages.json"),
      `${JSON.stringify({ version: 1, recipes: pageImages }, null, 2)}\n`,
      "utf8",
    );
    const renderedPageCount = Object.values(pageImages).reduce((count, pages) => count + pages.length, 0);
    console.log(`Created ${renderedPageCount} pre-rendered pages for ${index.recipes.length} recipes.`);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error("Could not pre-render cookbook pages:", error);
  process.exitCode = 1;
});
