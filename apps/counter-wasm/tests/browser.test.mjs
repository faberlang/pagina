// Headless Chrome test for the pure-Wasm counter app (zero TypeScript).
const count = `document.querySelector(".count")?.textContent`;

export default async function (page) {
  await page.waitFor(`${count} === "0"`, "wasm controller mounted (count 0)");
  for (let i = 0; i < 3; i += 1) await page.click('[data-pagina="inc"]');
  await page.waitFor(`${count} === "3"`, "count reaches 3");
  page.expect(await page.text(".count"), "3", "count after three increments");
  await page.click('[data-pagina="dec"]');
  await page.waitFor(`${count} === "2"`, "count reaches 2");
  page.expect(await page.text(".count"), "2", "count after a decrement");
  await page.click('[data-pagina="reset"]');
  await page.waitFor(`${count} === "0"`, "count resets");
  page.expect(await page.text(".count"), "0", "count after reset");
}
