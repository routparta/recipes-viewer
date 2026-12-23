import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  collection,
  doc,
  getDocs,
  getDoc,
  getFirestore,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const recipeGrid = document.querySelector("#recipe-grid");
const status = document.querySelector("#status");
const titleSearchInput = document.querySelector("#title-search-input");
const fulltextSearchInput = document.querySelector("#fulltext-search-input");
const categorySelect = document.querySelector("#category-select");
const resultCount = document.querySelector("#result-count");
const exportButton = document.querySelector("#export-button");
const recipeDialog = document.querySelector("#recipe-dialog");
const recipeDetail = document.querySelector("#recipe-detail");
const recipes = [];
const imageCache = new Map();
const imageContentTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);
let imageLoadError = false;

function isConfigured() {
  return firebaseConfig.apiKey !== "YOUR_FIREBASE_API_KEY"
    && firebaseConfig.projectId !== "YOUR_FIREBASE_PROJECT_ID";
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("cs");
}

function recipeText(recipe) {
  const sectionText = (recipe.sections ?? []).flatMap((section) => [
    section.name,
    ...(section.ingredients ?? []),
    ...(section.steps ?? []),
  ]);
  return normalize([
    recipe.title,
    recipe.general?.category,
    recipe.general?.portions,
    recipe.general?.difficulty,
    recipe.general?.prep_time,
    ...sectionText,
  ].join(" "));
}

function isValidImage(image) {
  return image
    && imageContentTypes.has(image.contentType)
    && typeof image.data === "string"
    && /^[A-Za-z0-9+/]+={0,2}$/.test(image.data);
}

async function getRecipeImage(recipeId) {
  if (!imageCache.has(recipeId)) {
    imageCache.set(recipeId, getDoc(doc(db, "recipeImages", recipeId))
      .then((snapshot) => snapshot.exists() ? snapshot.data() : null));
  }
  return imageCache.get(recipeId);
}

async function loadTileImage(element) {
  const { recipeId } = element.dataset;
  try {
    const image = await getRecipeImage(recipeId);
    if (!element.isConnected || !image) return;
    if (!isValidImage(image)) throw new Error(`Invalid image document for recipe ${recipeId}`);
    const img = document.createElement("img");
    img.src = `data:${image.contentType};base64,${image.data}`;
    img.alt = "";
    img.loading = "lazy";
    element.replaceChildren(img);
  } catch (error) {
    console.error(`Could not load image for recipe ${recipeId}:`, error);
    imageLoadError = true;
    if (element.isConnected) {
      setStatus("Recepty se načetly, ale některé obrázky se nepodařilo načíst. Zkontrolujte pravidla Firestore.", true);
    }
    imageCache.delete(recipeId);
  }
}

function setStatus(message, isError = false, loading = false) {
  status.hidden = !message;
  status.classList.toggle("status-error", isError);
  status.innerHTML = loading
    ? `<span class="loader" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`
    : escapeHtml(message);
}

function renderRecipes() {
  const titleQuery = normalize(titleSearchInput.value.trim());
  const fulltextQuery = normalize(fulltextSearchInput.value.trim());
  const category = categorySelect.value;
  const filtered = recipes.filter(({ id, data }) => (
    (!category || data.general?.category === category)
    && (!titleQuery || normalize(data.title).includes(titleQuery))
    && (!fulltextQuery || recipeText(data).includes(fulltextQuery))
  ));

  resultCount.textContent = `${filtered.length} ${filtered.length === 1 ? "recept" : "receptů"}`;
  recipeGrid.innerHTML = filtered.map(({ id, data }) => {
    return `
      <button class="recipe-card" type="button" data-recipe-id="${escapeHtml(id)}" aria-label="Otevřít recept ${escapeHtml(data.title || id)}">
        <span class="card-image" data-recipe-id="${escapeHtml(id)}"><span class="tile-placeholder">${escapeHtml(data.title || id)}</span></span>
        <span class="card-content">
          <span class="card-category">${escapeHtml(data.general?.category || "Bez kategorie")}</span>
          <span class="card-title">${escapeHtml(data.title || id)}</span>
        </span>
      </button>`;
  }).join("");

  recipeGrid.querySelectorAll(".recipe-card").forEach((card) => {
    card.addEventListener("click", () => openRecipe(card.dataset.recipeId));
  });
  recipeGrid.querySelectorAll(".card-image[data-recipe-id]").forEach((element) => {
    if (imageObserver) imageObserver.observe(element);
    else loadTileImage(element);
  });

  if (filtered.length === 0 && recipes.length > 0) setStatus("Žádné recepty neodpovídají hledání.");
  else if (imageLoadError) setStatus("Recepty se načetly, ale některé obrázky se nepodařilo načíst. Zkontrolujte pravidla Firestore.", true);
  else setStatus("");
}

function openRecipe(id) {
  const recipe = recipes.find((item) => item.id === id)?.data;
  if (!recipe) return;

  const general = recipe.general ?? {};
  const meta = [
    general.category,
    general.portions ? `${general.portions} porcí` : "",
    general.difficulty,
    general.prep_time,
  ].filter(Boolean);

  recipeDetail.innerHTML = `
    <p class="eyebrow">${escapeHtml(general.category || "Recept")}</p>
    <h2 id="dialog-title">${escapeHtml(recipe.title || id)}</h2>
    ${meta.length ? `<p class="recipe-meta">${meta.map(escapeHtml).join(" <span>·</span> ")}</p>` : ""}
    ${(recipe.sections ?? []).map((section, index) => `
      <section class="recipe-section">
        <h3>${escapeHtml(section.name || `Část ${index + 1}`)}</h3>
        ${section.ingredients?.length ? `
          <h4>Suroviny</h4>
          <ul>${section.ingredients.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
        ${section.steps?.length ? `
          <h4>Postup</h4>
          <ol>${section.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}
      </section>`).join("")}
    ${recipe.source ? `<p class="recipe-source">Zdroj: ${escapeHtml(recipe.source)}</p>` : ""}`;
  recipeDialog.showModal();
}

async function loadRecipes() {
  if (!isConfigured()) {
    setStatus("Nejdřív doplňte Firebase konfiguraci v souboru firebase-config.js.", true);
    return;
  }

  setStatus("Načítám recepty…", false, true);
  try {
    const snapshot = await getDocs(collection(db, "recipes"));
    recipes.splice(0, recipes.length, ...snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })).sort((a, b) => (a.data.title ?? a.id).localeCompare(b.data.title ?? b.id, "cs")));

    const categories = [...new Set(recipes.map(({ data }) => data.general?.category).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "cs"));
    categorySelect.innerHTML = '<option value="">Všechny kategorie</option>'
      + categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");

    exportButton.disabled = recipes.length === 0;
    renderRecipes();
    if (recipes.length === 0) setStatus("Zatím tu nejsou žádné recepty.");
  } catch (error) {
    console.error("Could not load recipes:", error);
    setStatus("Recepty se nepodařilo načíst. Zkontrolujte připojení a pravidla Firebase.", true);
  }
}

async function exportRecipes() {
  exportButton.disabled = true;
  exportButton.textContent = "Připravuji…";
  try {
    const { default: JSZip } = await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm");
    const zip = new JSZip();
    const recipeFolder = zip.folder("recipes");
    recipes.forEach(({ id, data }) => {
      recipeFolder.file(`${id}.json`, `${JSON.stringify(data, null, 2)}\n`);
    });

    const imagesFolder = zip.folder("images");
    await Promise.all(recipes.map(async ({ id }) => {
      const image = await getRecipeImage(id);
      if (!image) return;
      if (!isValidImage(image)) throw new Error(`Invalid image data for recipe ${id}`);
      const binary = atob(image.data);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const extension = image.contentType.split("/")[1].replace("jpeg", "jpg");
      const fileName = typeof image.fileName === "string"
        && image.fileName === image.fileName.split(/[\\/]/).pop()
        ? image.fileName
        : `${id}.${extension}`;
      imagesFolder.file(fileName, new Blob([bytes], { type: image.contentType }));
    }));

    const archive = await zip.generateAsync({ type: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(archive);
    link.download = "recepty.zip";
    link.click();
    URL.revokeObjectURL(link.href);
  } catch (error) {
    console.error("Could not export recipes:", error);
    setStatus("Export se nepodařilo vytvořit. Zkontrolujte dostupnost obrázků a zkuste to znovu.", true);
  } finally {
    exportButton.disabled = recipes.length === 0;
    exportButton.textContent = "Exportovat vše";
  }
}

titleSearchInput.addEventListener("input", renderRecipes);
fulltextSearchInput.addEventListener("input", renderRecipes);
categorySelect.addEventListener("change", renderRecipes);
exportButton.addEventListener("click", exportRecipes);
document.querySelector("#close-dialog").addEventListener("click", () => recipeDialog.close());
recipeDialog.addEventListener("click", (event) => {
  if (event.target === recipeDialog) recipeDialog.close();
});

const imageObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        loadTileImage(entry.target);
      }
    });
  }, { rootMargin: "150px" })
  : null;

loadRecipes();
