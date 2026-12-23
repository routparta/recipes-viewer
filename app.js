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
const recipeListView = document.querySelector("#recipe-list-view");
const recipePage = document.querySelector("#recipe-page");
const recipeDetail = document.querySelector("#recipe-detail");
const status = document.querySelector("#status");
const titleSearchInput = document.querySelector("#title-search-input");
const fulltextSearchInput = document.querySelector("#fulltext-search-input");
const categorySelect = document.querySelector("#category-select");
const resultCount = document.querySelector("#result-count");
const exportButton = document.querySelector("#export-button");
const welcomeScreen = document.querySelector("#welcome-screen");
const siteTitle = "Kuchařka Aleny Urbanové";
const recipes = [];
const imageCache = new Map();
const imageContentTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);
let imageLoadError = false;
let welcomeDismissed = false;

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

async function loadDetailImage(element, recipeId, title) {
  try {
    const image = await getRecipeImage(recipeId);
    if (!element.isConnected) return;
    if (!image) {
      element.closest(".recipe-heading").classList.add("recipe-heading-no-image");
      element.remove();
      return;
    }
    if (!isValidImage(image)) throw new Error(`Invalid image document for recipe ${recipeId}`);
    const img = document.createElement("img");
    img.src = `data:${image.contentType};base64,${image.data}`;
    img.alt = `Obrázek receptu ${title}`;
    element.replaceChildren(img);
  } catch (error) {
    console.error(`Could not load detail image for recipe ${recipeId}:`, error);
    imageCache.delete(recipeId);
    if (element.isConnected) {
      element.textContent = "Obrázek se nepodařilo načíst.";
      element.classList.add("recipe-heading-image-error");
    }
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
      <a class="recipe-card" href="#recipe/${escapeHtml(encodeURIComponent(id))}" aria-label="Otevřít recept ${escapeHtml(data.title || id)}">
        <span class="card-image" data-recipe-id="${escapeHtml(id)}"><span class="tile-placeholder">${escapeHtml(data.title || id)}</span></span>
        <span class="card-content">
          <span class="card-category">${escapeHtml(data.general?.category || "Bez kategorie")}</span>
          <span class="card-title">${escapeHtml(data.title || id)}</span>
        </span>
      </a>`;
  }).join("");

  recipeGrid.querySelectorAll(".card-image[data-recipe-id]").forEach((element) => {
    if (imageObserver) imageObserver.observe(element);
    else loadTileImage(element);
  });

  if (filtered.length === 0 && recipes.length > 0) setStatus("Žádné recepty neodpovídají hledání.");
  else if (imageLoadError) setStatus("Recepty se načetly, ale některé obrázky se nepodařilo načíst. Zkontrolujte pravidla Firestore.", true);
  else setStatus("");
}

function currentRecipeId() {
  const match = window.location.hash.match(/^#recipe\/(.+)$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function renderRecipeDetail(id) {
  const recipe = recipes.find((item) => item.id === id)?.data;
  if (!recipe) {
    recipeDetail.innerHTML = '<h2 id="recipe-page-title">Recept nebyl nalezen</h2>';
    document.title = siteTitle;
    return;
  }

  const general = recipe.general ?? {};
  const meta = [
    general.category,
    general.portions ? `${general.portions} porcí` : "",
    general.difficulty,
    general.prep_time,
  ].filter(Boolean);

  recipeDetail.innerHTML = `
    <button id="recipe-back-button" class="recipe-back-link" type="button" aria-label="Zpět na recepty">←</button>
    <div class="recipe-heading">
      <h2 id="recipe-page-title">${escapeHtml(recipe.title || id)}</h2>
      <span class="recipe-heading-image"></span>
    </div>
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
    `;
  const imageContainer = recipeDetail.querySelector(".recipe-heading-image");
  loadDetailImage(imageContainer, id, recipe.title || id);
  document.title = `${recipe.title || id} | ${siteTitle}`;
}

function renderCurrentPage() {
  const recipeId = currentRecipeId();
  const showingRecipe = recipeId !== null;
  recipeListView.hidden = showingRecipe;
  recipePage.hidden = !showingRecipe;
  welcomeScreen.hidden = showingRecipe || welcomeDismissed;
  document.title = siteTitle;
  if (showingRecipe) renderRecipeDetail(recipeId);
}

function dismissWelcomeScreen() {
  welcomeDismissed = true;
  welcomeScreen.hidden = true;
}

function handleWelcomeKeydown(event) {
  if (event.key === "Escape" && !welcomeScreen.hidden) {
    event.preventDefault();
    dismissWelcomeScreen();
  }
}

function handleRecipeCardClick(event) {
  if (!(event.target instanceof Element)) return;
  const card = event.target.closest("a.recipe-card");
  if (!card || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.replaceState(
    { ...history.state, recipeListScrollY: window.scrollY },
    "",
    window.location.href,
  );
  history.pushState({ fromRecipeList: true }, "", card.href);
  renderCurrentPage();
  window.scrollTo(0, 0);
}

function handleHistoryChange(event) {
  renderCurrentPage();
  if (currentRecipeId()) window.scrollTo(0, 0);
  else window.scrollTo(0, event.state?.recipeListScrollY ?? 0);
}

function returnToRecipeList() {
  if (history.state?.fromRecipeList) {
    history.back();
    return;
  }
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  renderCurrentPage();
  window.scrollTo(0, 0);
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
    renderCurrentPage();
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
recipeGrid.addEventListener("click", handleRecipeCardClick);
recipeDetail.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("#recipe-back-button")) {
    returnToRecipeList();
  }
});
window.addEventListener("popstate", handleHistoryChange);
welcomeScreen.addEventListener("click", dismissWelcomeScreen);
window.addEventListener("keydown", handleWelcomeKeydown);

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

renderCurrentPage();
loadRecipes();
