const siteTitle = "Kuchařka Aleny Urbanové";
const cookbookColors = {
  blue: "#edf2f8",
  brown: "#f5eee7",
  green: "#edf4e9",
  red: "#f7ece9",
  yellow: "#faf7e8",
};

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function cookbookColor(color) {
  return Object.hasOwn(cookbookColors, color) ? cookbookColors[color] : "#fffefa";
}

function renderCookbookRecipe({ id, data }, image, index, startOnOddPage) {
  const recipe = data;
  const general = recipe.general ?? {};
  const meta = [
    general.author ? `<strong>Autor:</strong> ${escapeHtml(general.author)}` : "",
    general.category ? `<strong>Kategorie:</strong> ${escapeHtml(general.category)}` : "",
    general.portions ? `<strong>Porce:</strong> ${escapeHtml(general.portions)}` : "",
    general.difficulty ? `<strong>Obtížnost:</strong> ${escapeHtml(general.difficulty)}` : "",
    general.prep_time ? `<strong>Doba přípravy:</strong> ${escapeHtml(general.prep_time)}` : "",
  ].filter(Boolean);
  const headerColor = cookbookColor(general.color);
  const imageMarkup = image
    ? `<img class="recipe-image" src="${escapeHtml(image.url)}" alt="">`
    : "";

  return `
    <section class="recipe${startOnOddPage ? " recipe-start-right" : ""}" data-recipe-id="${escapeHtml(id)}">
      <header class="recipe-heading" style="--section-background: ${headerColor}">
        <div>
          <h1 id="recipe-${index + 1}">${escapeHtml(recipe.title || id)}</h1>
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
    </section>`;
}

function renderCookbookContents(selectedRecipes, sortMode) {
  if (sortMode === "alphabetical") {
    return `
      <ul class="contents-list">
        ${selectedRecipes.map(({ id, data }, index) => `
          <li>
            <a href="#recipe-${index + 1}">${escapeHtml(data.title || id)}</a>
            <span class="contents-page" data-target="#recipe-${index + 1}"></span>
          </li>`).join("")}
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
          <li>
            <a href="#recipe-${index + 1}">${escapeHtml(recipe.data.title || recipe.id)}</a>
            <span class="contents-page" data-target="#recipe-${index + 1}"></span>
          </li>`).join("")}
      </ul>
    </section>`).join("");
}

export function renderCookbookDocument(
  selectedRecipes,
  images,
  sortMode,
  startOnOddPage,
  coverImageUrl,
  {
    includeCover = true,
    includeContents = true,
    includeRecipes = true,
    numberPages = true,
  } = {},
) {
  return `<!doctype html>
    <html lang="cs">
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(siteTitle)}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=DM+Mono&family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&display=swap" rel="stylesheet">
        <style>
          @page {
            size: A4;
            margin: 14mm 14mm 18mm;
          }
          @page :right {
            @bottom-left { content: none; }
            @bottom-right {
              content: ${numberPages ? "counter(page)" : "none"};
              color: #777168;
              font-family: "DM Sans", Arial, sans-serif;
              font-size: 9pt;
            }
          }
          @page :left {
            @bottom-left {
              content: ${numberPages ? "counter(page)" : "none"};
              color: #777168;
              font-family: "DM Sans", Arial, sans-serif;
              font-size: 9pt;
            }
            @bottom-right { content: none; }
          }
          @page :blank {
            @bottom-left { content: none; }
            @bottom-right { content: none; }
          }
          @page :first {
            @bottom-left { content: none; }
            @bottom-right { content: none; }
          }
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
          .cover {
            display: grid;
            width: 100%;
            height: 265mm;
            align-content: center;
            justify-items: center;
            gap: 12mm;
            break-after: page;
          }
          .cover h1 {
            margin: 0;
            font-size: 40pt;
            line-height: 1.1;
            text-align: center;
            text-transform: uppercase;
          }
          .cover-author {
            margin: 0;
            color: #b7794d;
            font-family: "Playfair Display", Georgia, serif;
            font-size: 33pt;
            line-height: 1.1;
            text-align: center;
          }
          .cover-image-frame {
            padding: 3mm;
            border: 1px solid #d6c6ab;
            border-radius: 2mm;
            background: #fffefa;
          }
          .cover-image {
            display: block;
            width: 145mm;
            height: 97mm;
            border-radius: 1mm;
            object-fit: cover;
          }
          .recipe { break-before: ${includeCover ? "page" : "auto"}; }
          .recipe-start-right { page-break-before: right; break-before: right; }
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
          .table-of-contents h1 { margin-bottom: 8mm; }
          .contents-category { margin-bottom: 6mm; break-inside: avoid; }
          .contents-category h2 { margin-bottom: 2mm; }
          .contents-list { list-style: none; padding: 0; }
          .contents-list li {
            display: flex;
            align-items: baseline;
            gap: 2mm;
            margin-bottom: 1.5mm;
          }
          .contents-list a {
            display: flex;
            flex: 1;
            align-items: baseline;
            min-width: 0;
            color: inherit;
            text-decoration: underline;
            text-decoration-color: #b7794d;
            text-underline-offset: 1mm;
          }
          .contents-list a::after {
            flex: 1;
            margin: 0 2mm;
            border-bottom: 1px dotted currentColor;
            content: "";
          }
          .contents-page {
            min-width: 6mm;
            color: #625e57;
            font-family: "DM Mono", monospace;
            text-align: right;
          }
        </style>
      </head>
      <body>
        ${includeCover ? `<section class="cover">
          <h1>Kuchařka</h1>
          <div class="cover-image-frame">
            <img class="cover-image" src="${escapeHtml(coverImageUrl)}" alt="">
          </div>
          <h2 class="cover-author">Aleny Urbanové</h2>
        </section>` : ""}
        ${includeContents ? `<section class="table-of-contents">
          <h1>Obsah</h1>
          ${renderCookbookContents(selectedRecipes, sortMode)}
        </section>` : ""}
        ${includeRecipes ? selectedRecipes.map((item, index) => renderCookbookRecipe(
    item,
    images[index],
    index,
    includeCover && startOnOddPage,
  )).join("") : ""}
      </body>
    </html>`;
}
