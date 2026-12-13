// Headless Chrome test for the pure-Wasm JSON + DOM subtree app (zero TypeScript).
const status = `document.querySelector(".status")?.textContent`;
const itemTexts = `Array.from(document.querySelectorAll(".items li"), (el) => el.textContent)`;

export default async function (page) {
  await page.waitFor(`${status} === "loaded 3"`, "items.json fetched and mounted");
  page.expect(await page.text(".title"), "Tasks", "title extracted via json_get");
  page.expect(
    await page.eval(itemTexts),
    ["Alpha [p0]", "Beta [p1]", "Gamma [plain]"],
    "initial list mounted via dom_create_with_class + dom_replace_children",
  );

  await page.click('[data-pagina="add"]');
  await page.waitFor(`${status} === "added 4"`, "added fourth item");
  page.expect(
    await page.eval(itemTexts),
    ["Alpha [p0]", "Beta [p1]", "Gamma [plain]", "item-4 [new]"],
    "item appended via dom_append",
  );

  await page.click('[data-pagina="drop"]');
  await page.waitFor(`${status} === "dropped"`, "dropped first item");
  page.expect(
    await page.eval(itemTexts),
    ["Beta [p1]", "Gamma [plain]", "item-4 [new]"],
    "first item removed via dom_remove",
  );

  await page.click('[data-pagina="clear"]');
  await page.waitFor(`${status} === "cleared"`, "cleared list");
  page.expect(await page.eval(itemTexts), [], "all children cleared via dom_clear");
}
