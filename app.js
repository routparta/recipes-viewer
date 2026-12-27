import { renderCookbookDocument as renderCookbookTemplate } from "./cookbook.js";

const recipeGrid = document.querySelector("#recipe-grid");
const recipeListView = document.querySelector("#recipe-list-view");
const recipePage = document.querySelector("#recipe-page");
const recipeDetail = document.querySelector("#recipe-detail");
const siteFooter = document.querySelector("#site-footer");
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
const helpToggle = document.querySelector("#help-toggle");
const helpPanel = document.querySelector("#help-panel");
const helpClose = document.querySelector("#help-close");
const siteTitle = "Kuchařka Aleny Urbanové";
const recipes = [];
const selectedRecipeIds = new Set();
const recipeImageFiles = new Map();
const cookbookPageImages = new Map();
const defaultCategoryImages = {
  "Dezerty": "dezerty.svg",
  "Hlavní jídla": "hlavni-jidla.svg",
  "Pečivo": "pecivo.svg",
  "Polévky": "polevky.svg",
  "Pomazánky": "pomazanky.svg",
  "Nápoje": "napoje.svg",
  "Přílohy": "prilohy.svg",
  "Sladká jídla": "sladka-jidla.svg",
  "Zavařování": "zavarovani.svg",
  "Ostatní": "ostatni.svg",
};
let welcomeDismissed = false;
let screenWakeLock = null;
let screenWakeLockRequest = null;
let screenWakeLockEnabled = false;
let screenWakeLockRetryOnVisible = false;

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
    recipe.general?.author,
    recipe.general?.portions,
    recipe.general?.difficulty,
    recipe.general?.prep_time,
    ...sectionText,
  ].join(" "));
}

function isSafeFileName(fileName) {
  return typeof fileName === "string"
    && fileName.length > 0
    && fileName !== "."
    && fileName !== ".."
    && !/[\\/]/.test(fileName);
}

function getRecipeImage(recipeId) {
  const fileName = recipeImageFiles.get(recipeId);
  if (!fileName) return null;
  return {
    fileName,
    url: new URL(`./img/recipes/${encodeURIComponent(fileName)}`, document.baseURI).href,
  };
}

function getDefaultCategoryImage(category) {
  const fileName = defaultCategoryImages[category] || defaultCategoryImages.Ostatní;
  return new URL(`./img/default/${fileName}`, document.baseURI).href;
}

async function loadTileImage(element) {
  const { recipeId } = element.dataset;
  const image = getRecipeImage(recipeId);
  const imageUrls = [
    ...(image ? [image.url] : []),
    getDefaultCategoryImage(element.dataset.category),
  ];

  for (const url of imageUrls) {
    try {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      await img.decode();
      if (!element.isConnected) return;
      element.replaceChildren(img);
      return;
    } catch (error) {
      console.error(`Could not load tile image for recipe ${recipeId} from ${url}:`, error);
    }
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
    const img = document.createElement("img");
    img.src = image.url;
    img.alt = `Obrázek receptu ${title}`;
    await img.decode();
    if (!element.isConnected) return;
    element.replaceChildren(img);
  } catch (error) {
    console.error(`Could not load detail image for recipe ${recipeId}:`, error);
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
          <span class="card-image" data-recipe-id="${escapeHtml(id)}" data-category="${escapeHtml(data.general?.category || "Ostatní")}"><span class="tile-placeholder">${escapeHtml(data.title || id)}</span></span>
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
  stopScreenWakeLock();
  const recipe = recipes.find((item) => item.id === id)?.data;
  if (!recipe) {
    recipeDetail.innerHTML = '<h2 id="recipe-page-title">Recept nebyl nalezen</h2>';
    document.title = siteTitle;
    return;
  }

  const general = recipe.general ?? {};
  const meta = [
    general.author ? `Autor: ${general.author}` : "",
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
    <div class="recipe-actions">
        <label class="screen-wake-lock-option">
          <input class="screen-wake-lock-checkbox" type="checkbox">
          Zabránit zhasnutí displeje
        </label>
        <p class="screen-wake-lock-status" role="status" aria-live="polite"></p>
      <p class="recipe-action-status" role="status" aria-live="polite"></p>
      <button class="button button-pdf" type="button" data-recipe-pdf="${escapeHtml(id)}">Vytvořit PDF</button>
      <button class="button button-export" type="button" data-recipe-export="${escapeHtml(id)}">Exportovat recept</button>
    </div>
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

function loadCookbookScript(targetWindow, src, errorMessage) {
  return new Promise((resolve, reject) => {
    const script = targetWindow.document.createElement("script");
    script.src = src;
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", () => reject(new Error(errorMessage)), { once: true });
    targetWindow.document.head.append(script);
  });
}

async function loadPdfLibraries(targetWindow) {
  await loadCookbookScript(
    targetWindow,
    "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js",
    "Could not load the PDF rendering library.",
  );
  await loadCookbookScript(
    targetWindow,
    "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js",
    "Could not load the PDF download library.",
  );
}

async function paginateCookbookDocument(targetWindow, selectedRecipes, options) {
  const images = selectedRecipes.map(({ id }) => getRecipeImage(id));
  targetWindow.document.open();
  targetWindow.document.write(renderCookbookTemplate(
    selectedRecipes,
    images,
    options.sortMode ?? "alphabetical",
    options.startOnOddPage ?? false,
    options.coverImageUrl ?? "",
    options,
  ));
  targetWindow.document.close();
  await Promise.all(Array.from(targetWindow.document.images, (image) => image.decode()));
  await targetWindow.document.fonts.ready;
  targetWindow.PagedConfig = { auto: false };
  await loadCookbookScript(
    targetWindow,
    "https://unpkg.com/pagedjs@0.5.0/dist/paged.polyfill.js",
    "Could not load the print pagination library.",
  );
  if (typeof targetWindow.PagedPolyfill?.preview !== "function") {
    throw new Error("Print pagination library did not initialize.");
  }
  await targetWindow.PagedPolyfill.preview();
}

async function renderPdfPage(pdf, targetWindow, page, pageWidth, pageHeight) {
  const canvas = await targetWindow.html2canvas(page, {
    backgroundColor: "#ffffff",
    scale: 1.5,
    useCORS: true,
  });
  try {
    const imageBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode a PDF page image."));
      }, "image/jpeg", 0.85);
    });
    pdf.addImage(
      new targetWindow.Uint8Array(await imageBlob.arrayBuffer()),
      "JPEG",
      0,
      0,
      pageWidth,
      pageHeight,
    );
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function triggerPdfDownload(pdf, fileName) {
  const downloadUrl = URL.createObjectURL(pdf.output("blob"));
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = fileName;
  document.body.append(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
}

function createPdfFrame() {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: "210mm",
    height: "297mm",
    border: "0",
  });
  document.body.append(frame);
  if (!frame.contentWindow) {
    frame.remove();
    throw new Error("Could not create the PDF rendering frame.");
  }
  return frame;
}

async function downloadCookbookPdf(
  targetWindow,
  { fileName = "kucharka-aleny-urbanove.pdf", numberPagesWhenMultiple = false } = {},
) {
  const { document: cookbookDocument } = targetWindow;
  const pages = Array.from(cookbookDocument.querySelectorAll(".pagedjs_page"));
  if (pages.length === 0) throw new Error("Cookbook pagination did not produce any pages.");
  if (typeof targetWindow.html2canvas !== "function") {
    throw new Error("PDF rendering library did not initialize.");
  }
  const { jsPDF } = targetWindow.jspdf ?? {};
  if (typeof jsPDF !== "function") throw new Error("PDF download library did not initialize.");

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const recipePageNumbers = new Map();
  pages.forEach((page, pageIndex) => {
    page.querySelectorAll('[id^="recipe-"]').forEach((target) => {
      if (!recipePageNumbers.has(target.id)) recipePageNumbers.set(target.id, pageIndex + 1);
    });
  });

  for (const [pageIndex, page] of pages.entries()) {
    if (pageIndex > 0) pdf.addPage();
    const canvas = await targetWindow.html2canvas(page, {
      backgroundColor: "#ffffff",
      scale: 1.5,
      useCORS: true,
    });
    const imageBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode a PDF page image."));
      }, "image/jpeg", 0.85);
    });
    pdf.addImage(
      new targetWindow.Uint8Array(await imageBlob.arrayBuffer()),
      "JPEG",
      0,
      0,
      pageWidth,
      pageHeight,
    );
    canvas.width = 0;
    canvas.height = 0;
    if (numberPagesWhenMultiple && pages.length > 1) {
      pdf.setTextColor(119, 113, 104);
      pdf.setFontSize(9);
      pdf.text(String(pageIndex + 1), pageWidth - 14, pageHeight - 8, { align: "right" });
    }
  }

  for (const [pageIndex, page] of pages.entries()) {
    const pageBounds = page.getBoundingClientRect();
    for (const link of page.querySelectorAll('.table-of-contents a[href^="#recipe-"]')) {
      const targetPageNumber = recipePageNumbers.get(link.getAttribute("href").slice(1));
      if (!targetPageNumber) throw new Error("A cookbook contents link has no recipe page.");
      pdf.setPage(pageIndex + 1);
      for (const bounds of link.getClientRects()) {
        pdf.link(
          (bounds.left - pageBounds.left) * pageWidth / pageBounds.width,
          (bounds.top - pageBounds.top) * pageHeight / pageBounds.height,
          bounds.width * pageWidth / pageBounds.width,
          bounds.height * pageHeight / pageBounds.height,
          { pageNumber: targetPageNumber },
        );
      }
    }
  }

  triggerPdfDownload(pdf, fileName);
}

async function downloadPreparedCookbookPdf(targetWindow, selectedRecipes, options) {
  const { document: cookbookDocument } = targetWindow;
  const pages = Array.from(cookbookDocument.querySelectorAll(".pagedjs_page"));
  if (pages.length === 0) throw new Error("Cookbook front matter did not produce any pages.");
  if (typeof targetWindow.html2canvas !== "function") {
    throw new Error("PDF rendering library did not initialize.");
  }
  const { jsPDF } = targetWindow.jspdf ?? {};
  if (typeof jsPDF !== "function") throw new Error("PDF download library did not initialize.");

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const recipePageNumbers = new Map();
  let pageCount = pages.length;
  selectedRecipes.forEach(({ id }, index) => {
    const recipePages = cookbookPageImages.get(id);
    if (!recipePages?.length) throw new Error(`No pre-rendered pages found for recipe ${id}.`);
    if (options.startOnOddPage && (pageCount + 1) % 2 === 0) pageCount++;
    recipePageNumbers.set(`recipe-${index + 1}`, pageCount + 1);
    pageCount += recipePages.length;
  });

  for (const [pageIndex, page] of pages.entries()) {
    if (pageIndex > 0) pdf.addPage();
    await renderPdfPage(pdf, targetWindow, page, pageWidth, pageHeight);
  }

  for (const [recipeIndex, { id }] of selectedRecipes.entries()) {
    cookbookButton.textContent = `Skládám PDF (${recipeIndex + 1}/${selectedRecipes.length})…`;
    const nextPageNumber = pdf.getNumberOfPages() + 1;
    if (options.startOnOddPage && nextPageNumber % 2 === 0) pdf.addPage();

    for (const fileName of cookbookPageImages.get(id)) {
      const response = await fetch(new URL(fileName, document.baseURI));
      if (!response.ok) {
        throw new Error(`Could not load a pre-rendered page for recipe ${id} (${response.status}).`);
      }
      const imageData = new targetWindow.Uint8Array(await response.arrayBuffer());
      pdf.addPage();
      pdf.addImage(imageData, "JPEG", 0, 0, pageWidth, pageHeight);
      if (options.numberPages !== false) {
        const pageNumber = pdf.getNumberOfPages();
        pdf.setTextColor(119, 113, 104);
        pdf.setFontSize(9);
        pdf.text(
          String(pageNumber),
          pageNumber % 2 === 1 ? pageWidth - 14 : 14,
          pageHeight - 8,
          { align: pageNumber % 2 === 1 ? "right" : "left" },
        );
      }
    }
  }

  for (const [pageIndex, page] of pages.entries()) {
    const pageBounds = page.getBoundingClientRect();
    for (const link of page.querySelectorAll('.table-of-contents a[href^="#recipe-"]')) {
      const targetId = link.getAttribute("href").slice(1);
      const targetPageNumber = recipePageNumbers.get(targetId);
      if (!targetPageNumber) throw new Error("A cookbook contents link has no recipe page.");
      pdf.setPage(pageIndex + 1);
      for (const bounds of link.getClientRects()) {
        pdf.link(
          (bounds.left - pageBounds.left) * pageWidth / pageBounds.width,
          (bounds.top - pageBounds.top) * pageHeight / pageBounds.height,
          bounds.width * pageWidth / pageBounds.width,
          bounds.height * pageHeight / pageBounds.height,
          { pageNumber: targetPageNumber },
        );
      }

      const pageNumberElement = link.nextElementSibling;
      if (!(pageNumberElement instanceof targetWindow.HTMLElement)) {
        throw new Error("A cookbook contents entry has no page number element.");
      }
      if (options.numberPages !== false) {
        const bounds = pageNumberElement.getBoundingClientRect();
        pdf.setTextColor(98, 94, 87);
        pdf.setFontSize(9);
        pdf.text(
          String(targetPageNumber),
          (bounds.right - pageBounds.left) * pageWidth / pageBounds.width,
          (bounds.bottom - pageBounds.top) * pageHeight / pageBounds.height,
          { align: "right" },
        );
      }
    }
  }

  triggerPdfDownload(pdf, options.fileName ?? "kucharka-aleny-urbanove.pdf");
}

async function createCookbookPdf() {
  const sortMode = cookbookSortSelect.value;
  const startOnOddPage = cookbookOddPages.checked;
  const selectedRecipes = sortCookbookRecipes(
    recipes.filter(({ id }) => selectedRecipeIds.has(id)),
    sortMode,
  );
  if (selectedRecipes.length === 0) return;

  cookbookButton.disabled = true;
  cookbookButton.textContent = "Vytvářím PDF…";
  let frame;
  try {
    frame = createPdfFrame();
    await renderAndDownloadPreparedCookbookPdf(frame.contentWindow, selectedRecipes, {
      sortMode,
      startOnOddPage,
      coverImageUrl: new URL("./img/title.jpg", document.baseURI).href,
      includeRecipes: false,
    });
  } catch (error) {
    console.error("Could not create cookbook PDF:", error);
    setStatus("PDF se nepodařilo vytvořit. Zkontrolujte připojení a zkuste to znovu.", true);
  } finally {
    frame?.remove();
    cookbookButton.disabled = selectedRecipeIds.size === 0;
    cookbookButton.textContent = `Vytvořit PDF (${selectedRecipeIds.size})`;
  }
}

async function renderAndDownloadPdf(printWindow, selectedRecipes, options) {
  await paginateCookbookDocument(printWindow, selectedRecipes, options);
  await loadPdfLibraries(printWindow);
  await downloadCookbookPdf(printWindow, options);
}

async function renderAndDownloadPreparedCookbookPdf(targetWindow, selectedRecipes, options) {
  await paginateCookbookDocument(targetWindow, selectedRecipes, options);
  await loadPdfLibraries(targetWindow);
  await downloadPreparedCookbookPdf(targetWindow, selectedRecipes, options);
}

async function createRecipePdf(recipeId, button) {
  const recipe = recipes.find((item) => item.id === recipeId);
  if (!recipe) return;
  button.disabled = true;
  button.textContent = "Vytvářím PDF…";
  let frame;
  try {
    frame = createPdfFrame();
    await renderAndDownloadPdf(frame.contentWindow, [recipe], {
      fileName: `recept-${recipeId}.pdf`,
      includeCover: false,
      includeContents: false,
      numberPages: false,
      numberPagesWhenMultiple: true,
    });
  } catch (error) {
    console.error("Could not create recipe PDF:", error);
    showRecipeActionStatus("PDF se nepodařilo vytvořit. Zkontrolujte připojení a zkuste to znovu.", true);
  } finally {
    frame?.remove();
    button.disabled = false;
    button.textContent = "Vytvořit PDF";
  }
}

function showRecipeActionStatus(message, isError = false) {
  const actionStatus = recipeDetail.querySelector(".recipe-action-status");
  if (!actionStatus) return;
  actionStatus.textContent = message;
  actionStatus.classList.toggle("status-error", isError);
}

function showScreenWakeLockStatus(message, isError = false) {
  const wakeLockStatus = recipeDetail.querySelector(".screen-wake-lock-status");
  if (!wakeLockStatus) return;
  wakeLockStatus.textContent = message;
  wakeLockStatus.classList.toggle("status-error", isError);
}

function releaseScreenWakeLock() {
  if (!screenWakeLock) return;
  const lock = screenWakeLock;
  screenWakeLock = null;
  lock.release().catch((error) => {
    console.error("Could not release screen wake lock:", error);
  });
}

function stopScreenWakeLock() {
  screenWakeLockEnabled = false;
  screenWakeLockRetryOnVisible = false;
  const checkbox = recipeDetail.querySelector(".screen-wake-lock-checkbox");
  if (checkbox) checkbox.checked = false;
  showScreenWakeLockStatus("");
  releaseScreenWakeLock();
}

function failScreenWakeLock(message, error) {
  if (error) console.error("Could not acquire screen wake lock:", error);
  screenWakeLockEnabled = false;
  const checkbox = recipeDetail.querySelector(".screen-wake-lock-checkbox");
  if (checkbox) checkbox.checked = false;
  showScreenWakeLockStatus(message, true);
}

async function requestScreenWakeLock() {
  if (!screenWakeLockEnabled || recipePage.hidden || document.visibilityState !== "visible") return;
  if (screenWakeLock && !screenWakeLock.released) return;
  if (screenWakeLockRequest) return screenWakeLockRequest;
  if (!("wakeLock" in navigator)) {
    failScreenWakeLock("Tato funkce není v prohlížeči dostupná. Zkuste stránku otevřít přes HTTPS v jiném prohlížeči.");
    return;
  }

  const request = (async () => {
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!screenWakeLockEnabled || recipePage.hidden || document.visibilityState !== "visible") {
        await lock.release();
        return;
      }
      screenWakeLock = lock;
      lock.addEventListener("release", () => {
        if (screenWakeLock === lock) screenWakeLock = null;
      });
      showScreenWakeLockStatus("");
    } catch (error) {
      if (screenWakeLockEnabled) {
        failScreenWakeLock("Zámku displeje se nepodařilo zabránit. Zkontrolujte HTTPS a oprávnění prohlížeče.", error);
      }
    }
  })();
  screenWakeLockRequest = request;
  try {
    await request;
  } finally {
    if (screenWakeLockRequest === request) {
      screenWakeLockRequest = null;
      const shouldRetry = screenWakeLockRetryOnVisible;
      screenWakeLockRetryOnVisible = false;
      if (
        shouldRetry
        && screenWakeLockEnabled
        && !screenWakeLock
        && document.visibilityState === "visible"
      ) {
        void requestScreenWakeLock();
      }
    }
  }
}

function renderCurrentPage() {
  const recipeId = currentRecipeId();
  const showingRecipe = recipeId !== null;
  if (!showingRecipe) stopScreenWakeLock();
  recipeListView.hidden = showingRecipe;
  recipePage.hidden = !showingRecipe;
  siteFooter.hidden = showingRecipe;
  welcomeScreen.hidden = showingRecipe || welcomeDismissed;
  document.title = siteTitle;
  if (showingRecipe) renderRecipeDetail(recipeId);
}

function dismissWelcomeScreen() {
  welcomeDismissed = true;
  welcomeScreen.hidden = true;
}

function handleWelcomeKeydown(event) {
  if (event.key !== "Escape") return;
  if (helpPanel.open) {
    event.preventDefault();
    helpPanel.close();
    return;
  }
  if (!welcomeScreen.hidden) {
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
  setStatus("Načítám recepty…", false, true);
  try {
    const indexResponse = await fetch(new URL("./recipe-index.json", document.baseURI));
    if (!indexResponse.ok) throw new Error(`Could not load recipe index (${indexResponse.status})`);
    const index = await indexResponse.json();
    if (
      !index
      || !Array.isArray(index.recipes)
      || !index.images
      || typeof index.images !== "object"
      || Array.isArray(index.images)
    ) {
      throw new Error("Recipe index has an invalid format.");
    }

    const recipeIds = index.recipes;
    if (
      recipeIds.some((id) => !isSafeFileName(id))
      || new Set(recipeIds).size !== recipeIds.length
    ) {
      throw new Error("Recipe index contains an invalid or duplicate recipe ID.");
    }

    const cookbookPagesResponse = await fetch(new URL("./cookbook-pages.json", document.baseURI));
    if (!cookbookPagesResponse.ok) {
      throw new Error(`Could not load cookbook page index (${cookbookPagesResponse.status})`);
    }
    const cookbookPagesIndex = await cookbookPagesResponse.json();
    if (
      !cookbookPagesIndex
      || cookbookPagesIndex.version !== 1
      || !cookbookPagesIndex.recipes
      || typeof cookbookPagesIndex.recipes !== "object"
      || Array.isArray(cookbookPagesIndex.recipes)
    ) {
      throw new Error("Cookbook page index has an invalid format.");
    }
    const cookbookPageEntries = Object.entries(cookbookPagesIndex.recipes);
    if (
      cookbookPageEntries.length !== recipeIds.length
      || cookbookPageEntries.some(([id, pageFiles]) => (
        !recipeIds.includes(id)
        || !Array.isArray(pageFiles)
        || pageFiles.length === 0
        || pageFiles.some((fileName) => !/^cookbook-pages\/\d+-\d+\.jpg$/.test(fileName))
      ))
    ) {
      throw new Error("Cookbook page index contains invalid recipe page files.");
    }
    cookbookPageImages.clear();
    cookbookPageEntries.forEach(([id, pageFiles]) => cookbookPageImages.set(id, pageFiles));

    const imageEntries = Object.entries(index.images);
    if (imageEntries.some(([id, fileName]) => (
      !isSafeFileName(id)
      || !recipeIds.includes(id)
      || !isSafeFileName(fileName)
    ))) {
      throw new Error("Recipe index contains an invalid image file name.");
    }
    recipeImageFiles.clear();
    imageEntries.forEach(([id, fileName]) => recipeImageFiles.set(id, fileName));

    const loadedRecipes = await Promise.all(recipeIds.map(async (id) => {
      const recipeResponse = await fetch(new URL(
        `./recipes/${encodeURIComponent(id)}.json`,
        document.baseURI,
      ));
      if (!recipeResponse.ok) {
        throw new Error(`Could not load recipe ${id} (${recipeResponse.status})`);
      }
      const data = await recipeResponse.json();
      if (!data || typeof data.title !== "string" || !Array.isArray(data.sections)) {
        throw new Error(`Recipe ${id} has an invalid format.`);
      }
      return { id, data };
    }));

    recipes.splice(0, recipes.length, ...loadedRecipes
      .sort((a, b) => (a.data.title ?? a.id).localeCompare(b.data.title ?? b.id, "cs")));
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
    setStatus("Recepty se nepodařilo načíst. Zkontrolujte recipe-index.json, cookbook-pages.json a soubory v recipes/.", true);
  }
}

async function createRecipeArchive(recipeItems, archiveName) {
  const { default: JSZip } = await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm");
  const zip = new JSZip();
  const recipeFolder = zip.folder("recipes");
  recipeItems.forEach(({ id, data }) => {
    recipeFolder.file(`${id}.json`, `${JSON.stringify(data, null, 2)}\n`);
  });

  const imagesFolder = zip.folder("images");
  await Promise.all(recipeItems.map(async ({ id }) => {
    const image = await getRecipeImage(id);
    if (!image) return;
    const response = await fetch(image.url);
    if (!response.ok) throw new Error(`Could not load image for recipe ${id} (${response.status})`);
    imagesFolder.file(image.fileName, await response.blob());
  }));

  const archive = await zip.generateAsync({ type: "blob" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(archive);
  link.download = archiveName;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function exportRecipes() {
  exportButton.disabled = true;
  exportButton.textContent = "Připravuji…";
  try {
    await createRecipeArchive(recipes, "recepty.zip");
  } catch (error) {
    console.error("Could not export recipes:", error);
    setStatus("Export se nepodařilo vytvořit. Zkontrolujte lokální soubory a zkuste to znovu.", true);
  } finally {
    exportButton.disabled = recipes.length === 0;
    exportButton.textContent = "Exportovat vše";
  }
}

async function exportSingleRecipe(recipeId, button) {
  const recipe = recipes.find((item) => item.id === recipeId);
  if (!recipe) return;
  button.disabled = true;
  button.textContent = "Připravuji…";
  showRecipeActionStatus("");
  try {
    await createRecipeArchive([recipe], `recept-${recipeId}.zip`);
  } catch (error) {
    console.error(`Could not export recipe ${recipeId}:`, error);
    showRecipeActionStatus("Export se nepodařilo vytvořit. Zkontrolujte lokální soubory a zkuste to znovu.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Exportovat recept";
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
  if (!(event.target instanceof Element)) return;
  const backButton = event.target.closest("#recipe-back-button");
  if (backButton) returnToRecipeList();
  const pdfButton = event.target.closest("[data-recipe-pdf]");
  if (pdfButton) createRecipePdf(pdfButton.dataset.recipePdf, pdfButton);
  const exportRecipeButton = event.target.closest("[data-recipe-export]");
  if (exportRecipeButton) exportSingleRecipe(exportRecipeButton.dataset.recipeExport, exportRecipeButton);
});
recipeDetail.addEventListener("change", (event) => {
  if (!(event.target instanceof HTMLInputElement) || !event.target.matches(".screen-wake-lock-checkbox")) return;
  screenWakeLockEnabled = event.target.checked;
  showScreenWakeLockStatus("");
  if (screenWakeLockEnabled) void requestScreenWakeLock();
  else {
    screenWakeLockRetryOnVisible = false;
    releaseScreenWakeLock();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && screenWakeLockEnabled) {
    if (screenWakeLockRequest) screenWakeLockRetryOnVisible = true;
    else void requestScreenWakeLock();
  }
});
window.addEventListener("popstate", handleHistoryChange);
welcomeScreen.addEventListener("click", dismissWelcomeScreen);
window.addEventListener("keydown", handleWelcomeKeydown);
helpToggle.addEventListener("click", () => {
  if (helpPanel.open) {
    helpPanel.close();
    return;
  }
  helpPanel.show();
  helpToggle.setAttribute("aria-expanded", "true");
  helpToggle.setAttribute("aria-label", "Zavřít nápovědu");
  helpClose.focus();
});
helpClose.addEventListener("click", () => helpPanel.close());
helpPanel.addEventListener("close", () => {
  helpToggle.setAttribute("aria-expanded", "false");
  helpToggle.setAttribute("aria-label", "Otevřít nápovědu");
  helpToggle.focus();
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

renderCurrentPage();
loadRecipes();
