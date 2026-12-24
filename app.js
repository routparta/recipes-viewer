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
const selectVisibleRecipes = document.querySelector("#select-visible-recipes");
const selectedRecipeCount = document.querySelector("#selected-recipe-count");
const cookbookSortSelect = document.querySelector("#cookbook-sort");
const cookbookOddPages = document.querySelector("#cookbook-odd-pages");
const cookbookButton = document.querySelector("#cookbook-button");
const exportButton = document.querySelector("#export-button");
const welcomeScreen = document.querySelector("#welcome-screen");
const siteTitle = "Kuchařka Aleny Urbanové";
const recipes = [];
const selectedRecipeIds = new Set();
const imageCache = new Map();
const imageContentTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);
const cookbookColors = {
  blue: "#edf2f8",
  brown: "#f5eee7",
  green: "#edf4e9",
  red: "#f7ece9",
  yellow: "#faf7e8",
};
let imageLoadError = false;
let welcomeDismissed = false;

function cookbookColor(color) {
  return Object.hasOwn(cookbookColors, color) ? cookbookColors[color] : "#fffefa";
}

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

function getFilteredRecipes() {
  const titleQuery = normalize(titleSearchInput.value.trim());
  const fulltextQuery = normalize(fulltextSearchInput.value.trim());
  const category = categorySelect.value;
  return recipes.filter(({ data }) => (
    (!category || data.general?.category === category)
    && (!titleQuery || normalize(data.title).includes(titleQuery))
    && (!fulltextQuery || recipeText(data).includes(fulltextQuery))
  ));
}

function renderRecipes() {
  const filtered = getFilteredRecipes();
  resultCount.textContent = `${filtered.length} ${filtered.length === 1 ? "recept" : "receptů"}`;
  const allVisibleSelected = filtered.length > 0
    && filtered.every(({ id }) => selectedRecipeIds.has(id));
  const someVisibleSelected = filtered.some(({ id }) => selectedRecipeIds.has(id));
  selectVisibleRecipes.checked = allVisibleSelected;
  selectVisibleRecipes.indeterminate = someVisibleSelected && !allVisibleSelected;
  selectVisibleRecipes.disabled = filtered.length === 0;
  selectedRecipeCount.textContent = `Vybráno ${selectedRecipeIds.size} z ${recipes.length}`;
  cookbookButton.disabled = selectedRecipeIds.size === 0;
  cookbookButton.textContent = `Vytvořit PDF (${selectedRecipeIds.size})`;

  recipeGrid.innerHTML = filtered.map(({ id, data }) => {
    return `
      <article class="recipe-card">
        <a class="recipe-card-link" href="#recipe/${escapeHtml(encodeURIComponent(id))}" aria-label="Otevřít recept ${escapeHtml(data.title || id)}">
          <span class="card-image" data-recipe-id="${escapeHtml(id)}"><span class="tile-placeholder">${escapeHtml(data.title || id)}</span></span>
          <span class="card-content">
            <span class="card-category">${escapeHtml(data.general?.category || "Bez kategorie")}</span>
            <span class="card-title">${escapeHtml(data.title || id)}</span>
          </span>
        </a>
        <label class="recipe-select">
          <input type="checkbox" data-recipe-select="${escapeHtml(id)}" aria-label="Zahrnout ${escapeHtml(data.title || id)} do kuchařky" title="Zahrnout ${escapeHtml(data.title || id)} do PDF" ${selectedRecipeIds.has(id) ? "checked" : ""}>
        </label>
      </article>`;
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

function handleRecipeSelectionChange(event) {
  if (!(event.target instanceof HTMLInputElement)) return;
  const recipeId = event.target.dataset.recipeSelect;
  if (!recipeId) return;
  if (event.target.checked) selectedRecipeIds.add(recipeId);
  else selectedRecipeIds.delete(recipeId);
  renderRecipes();
}

function selectVisibleRecipeCards() {
  getFilteredRecipes().forEach(({ id }) => {
    if (selectVisibleRecipes.checked) selectedRecipeIds.add(id);
    else selectedRecipeIds.delete(id);
  });
  renderRecipes();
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

function sortCookbookRecipes(selectedRecipes, sortMode) {
  return [...selectedRecipes].sort((a, b) => {
    if (sortMode === "category") {
      const categoryComparison = (a.data.general?.category || "Bez kategorie")
        .localeCompare(b.data.general?.category || "Bez kategorie", "cs");
      if (categoryComparison !== 0) return categoryComparison;
    }
    return (a.data.title || a.id)
      .localeCompare(b.data.title || b.id, "cs", { sensitivity: "base" });
  });
}

function renderCookbookRecipe({ id, data }, image, index) {
  const recipe = data;
  const general = recipe.general ?? {};
  const meta = [
    general.category ? `<strong>Kategorie:</strong> ${escapeHtml(general.category)}` : "",
    general.portions ? `<strong>Porce:</strong> ${escapeHtml(general.portions)}` : "",
    general.difficulty ? `<strong>Obtížnost:</strong> ${escapeHtml(general.difficulty)}` : "",
    general.prep_time ? `<strong>Doba přípravy:</strong> ${escapeHtml(general.prep_time)}` : "",
  ].filter(Boolean);
  const headerColor = cookbookColor(general.color);
  const imageMarkup = image
    ? `<img class="recipe-image" src="data:${image.contentType};base64,${image.data}" alt="">`
    : "";

  return `
    <article id="recipe-${index + 1}" class="recipe">
      <header class="recipe-heading" style="--section-background: ${headerColor}">
        <div>
          <h1>${escapeHtml(recipe.title || id)}</h1>
          ${meta.length ? `<p class="recipe-meta">${meta.join(" <span aria-hidden=\"true\">|</span> ")}</p>` : ""}
        </div>
        ${imageMarkup}
      </header>
      ${(recipe.sections ?? []).map((section, index) => {
    const sectionColor = cookbookColor(section.color || general.color);
    return `
        <section class="recipe-section" style="--section-background: ${sectionColor}">
          <h2>${escapeHtml(section.name || `Část ${index + 1}`)}</h2>
          ${section.ingredients?.length ? `
            <h3>Suroviny</h3>
            <ul>${section.ingredients.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
          ${section.steps?.length ? `
            <h3>Postup</h3>
            <ol>${section.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}
        </section>`;
  }).join("")}
    </article>`;
}

function renderCookbookContents(selectedRecipes, sortMode) {
  if (sortMode === "alphabetical") {
    return `
      <ul class="contents-list">
        ${selectedRecipes.map(({ id, data }, index) => `
          <li><a href="#recipe-${index + 1}">${escapeHtml(data.title || id)}</a></li>`).join("")}
      </ul>`;
  }

  const categories = [];
  selectedRecipes.forEach((recipe, index) => {
    const category = recipe.data.general?.category || "Bez kategorie";
    let group = categories.at(-1);
    if (!group || group.name !== category) {
      group = { name: category, recipes: [] };
      categories.push(group);
    }
    group.recipes.push({ recipe, index });
  });

  return categories.map(({ name, recipes: categoryRecipes }) => `
    <section class="contents-category">
      <h2>${escapeHtml(name)}</h2>
      <ul class="contents-list">
        ${categoryRecipes.map(({ recipe, index }) => `
          <li><a href="#recipe-${index + 1}">${escapeHtml(recipe.data.title || recipe.id)}</a></li>`).join("")}
      </ul>
    </section>`).join("");
}

function renderCookbookDocument(selectedRecipes, images, sortMode, startOnOddPage) {
  return `<!doctype html>
    <html lang="cs">
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(siteTitle)}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&display=swap" rel="stylesheet">
        <style>
          @page { size: A4; margin: 12mm; }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            color: #171717;
            font-family: "DM Sans", Arial, sans-serif;
            font-size: 11pt;
            line-height: 1.25;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .recipe { break-before: page; }
          .recipe:first-child { break-before: auto; }
          .start-on-odd-page .recipe { break-before: right; }
          .start-on-odd-page .recipe:first-child { break-before: auto; }
          .recipe-heading, .recipe-section {
            margin-bottom: 4mm;
            padding: 5mm;
            border: 1px solid #222;
            border-radius: 4mm;
            background: var(--section-background, #fffefa);
          }
          .recipe-heading {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 6mm;
          }
          .recipe-heading > div { flex: 1; min-width: 0; }
          h1, h2, h3 { font-family: "Playfair Display", Georgia, serif; }
          h1 { margin: 0 0 5mm; font-size: 25pt; line-height: 1.12; }
          h2 { margin: 0 0 1.5mm; font-size: 17pt; line-height: 1.2; }
          h3 { margin: 2mm 0 .5mm; font-size: 12pt; line-height: 1.2; }
          .recipe-meta { display: flex; flex-wrap: wrap; gap: 1mm 3mm; margin: 0; }
          .recipe-meta span { color: #777; }
          .recipe-image { width: 48mm; max-height: 38mm; border-radius: 3mm; object-fit: cover; }
          .recipe-section { break-inside: avoid; }
          ul, ol { margin: 0; padding-left: 6mm; }
          .recipe-section ul, .recipe-section ol { line-height: 1.2; }
          .recipe-section li { margin: 0; padding: 0 0 0 1mm; }
          .table-of-contents { break-before: page; }
          .table-of-contents h1 { margin-bottom: 8mm; }
          .contents-category { margin-bottom: 6mm; break-inside: avoid; }
          .contents-category h2 { margin-bottom: 2mm; }
          .contents-list { list-style: none; padding: 0; }
          .contents-list a { color: inherit; text-decoration: none; }
          .contents-list li { margin-bottom: 1.5mm; }
          @media screen {
            body { max-width: 210mm; margin: 12mm auto; padding: 0 12mm; }
            .recipe { margin-bottom: 12mm; }
            .contents-list a { color: #526647; text-decoration: underline; }
          }
        </style>
      </head>
      <body class="${startOnOddPage ? "start-on-odd-page" : ""}">
        ${selectedRecipes.map((item, index) => renderCookbookRecipe(item, images[index], index)).join("")}
        <section class="table-of-contents">
          <h1>Obsah</h1>
          ${renderCookbookContents(selectedRecipes, sortMode)}
        </section>
      </body>
    </html>`;
}

async function createCookbookPdf() {
  const sortMode = cookbookSortSelect.value;
  const startOnOddPage = cookbookOddPages.checked;
  const selectedRecipes = sortCookbookRecipes(
    recipes.filter(({ id }) => selectedRecipeIds.has(id)),
    sortMode,
  );
  if (selectedRecipes.length === 0) return;

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    setStatus("Pro vytvoření PDF povolte v prohlížeči vyskakovací okna.", true);
    return;
  }

  cookbookButton.disabled = true;
  cookbookButton.textContent = "Připravuji PDF…";
  setStatus("Připravuji PDF…", false, true);

  try {
    const images = await Promise.all(selectedRecipes.map(async ({ id }) => {
      const image = await getRecipeImage(id);
      if (image && !isValidImage(image)) throw new Error(`Invalid image data for recipe ${id}`);
      return image;
    }));

    printWindow.document.open();
    printWindow.document.write(renderCookbookDocument(
      selectedRecipes,
      images,
      sortMode,
      startOnOddPage,
    ));
    printWindow.document.close();
    await Promise.all(Array.from(printWindow.document.images, (image) => image.decode()));
    await printWindow.document.fonts.ready;
    printWindow.focus();
    printWindow.print();
    setStatus("Kuchařka je připravená. V dialogu tisku zvolte „Uložit jako PDF“.");
  } catch (error) {
    console.error("Could not create cookbook PDF:", error);
    printWindow.close();
    setStatus("PDF se nepodařilo připravit. Zkontrolujte připojení a zkuste to znovu.", true);
  } finally {
    cookbookButton.disabled = selectedRecipeIds.size === 0;
    cookbookButton.textContent = `Vytvořit PDF (${selectedRecipeIds.size})`;
  }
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
  const card = event.target.closest("a.recipe-card-link");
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
    selectedRecipeIds.clear();
    recipes.forEach(({ id }) => selectedRecipeIds.add(id));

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
selectVisibleRecipes.addEventListener("change", selectVisibleRecipeCards);
cookbookButton.addEventListener("click", createCookbookPdf);
recipeGrid.addEventListener("change", handleRecipeSelectionChange);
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
