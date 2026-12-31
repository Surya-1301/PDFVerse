import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const robots = await readFile(
  new URL("../public/robots.txt", import.meta.url),
  "utf8",
);
const sitemap = await readFile(
  new URL("../public/sitemap.xml", import.meta.url),
  "utf8",
);

test("Google can crawl category-return variants to discover their canonicals", () => {
  const disallowsReturnCategory = robots
    .split(/\r?\n/)
    .some((line) => /^Disallow:\s*.*returnCategory=/i.test(line));

  assert.equal(disallowsReturnCategory, false);
});

test("sitemap URLs use the trailing-slash URL served without a redirect", () => {
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(
    ([, value]) => new URL(value),
  );
  const redirectedUrls = urls.filter(
    ({ pathname }) => pathname !== "/" && !pathname.endsWith("/"),
  );

  assert.ok(urls.length > 0, "sitemap should contain URLs");
  assert.deepEqual(redirectedUrls, []);
});

test("internal route links use the trailing-slash URL served without a redirect", async () => {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const { getRouter } = await vite.ssrLoadModule("/src/router.tsx");
    const router = getRouter();

    assert.equal(router.resolvePathWithBase("/", "/contact"), "/contact/");
  } finally {
    await vite.close();
  }
});
