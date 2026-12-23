import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import Eleventy from "@11ty/eleventy";
import { load } from "js-yaml";
import { DOMParser, parseHTML } from "linkedom";

import {
  bonbonBody,
  bonbonFrontMatter,
  buildTocOpml,
  directMarkdownChildren,
  hasMarkdownTwin,
  markdownPath,
  resolveMarkdownHref,
} from "../eleventy/bonbon.js";
import collectionsPlugin from "../eleventy/collections.js";
import directoriesPlugin from "../eleventy/directories.js";
import filtersPlugin from "../eleventy/filters.js";

test("maps Web URLs to co-located Markdown paths while preserving query and hash", () =>
{
  assert.equal(markdownPath("/"), "/index.md");
  assert.equal(markdownPath("/about/"), "/about/index.md");
  assert.equal(markdownPath("/about/?ref=nav#contact"), "/about/index.md?ref=nav#contact");
  assert.equal(markdownPath("/2026/10/07/gemposts.html"), "/2026/10/07/gemposts.md");
  assert.equal(markdownPath("/2026/10/07/gemposts.html#fn:1"), "/2026/10/07/gemposts.md#fn:1");
});

test("rewrites eligible internal links to Markdown and leaves HTML-only or external links intact", () =>
{
  const routes = new Set(["/", "/about/", "/site/design/", "/2026/10/07/gemposts.html"]);

  assert.equal(resolveMarkdownHref("/about", "/writing/", routes), "/about/index.md");
  assert.equal(resolveMarkdownHref("design", "/site/", routes), "/site/design/index.md");
  assert.equal(resolveMarkdownHref("/2026/10/07/gemposts#fn:1", "/", routes), "/2026/10/07/gemposts.md#fn:1");
  assert.equal(resolveMarkdownHref("https://hans.gerwitz.com/about#contact", "/", routes), "/about/index.md#contact");
  assert.equal(resolveMarkdownHref("/toys/orbital", "/projects/", routes), "/toys/orbital/");
  assert.equal(resolveMarkdownHref("https://example.com/page", "/", routes), "https://example.com/page");
  assert.equal(resolveMarkdownHref("gemini://hans.gerwitz.com/capsule/", "/", routes), "gemini://hans.gerwitz.com/capsule/");
});

test("serializes BonBon front matter with RFC 822 pubDate, resolved image, and neighbor links", () =>
{
  const entry = {
    inputPath: "./src/projects/road-cows/index.md",
    fileSlug: "road-cows",
    url: "/projects/road-cows/",
    urlPrev: "/projects/prev/index.md",
    urlNext: "/projects/next/index.md",
    data: {
      title: 'Road "Cows": A Study',
      description: "Warning cows from around the world",
      contentDate: new Date("2026-10-20T00:00:00Z"),
      external: "https://example.com/cows",
      sharing: { image: "preview.png" },
    },
  };

  const frontMatter = bonbonFrontMatter({ entry });
  assert.match(frontMatter, /^---\n[\s\S]+\n---$/);

  const parsed = load(frontMatter.replace(/^---\n|\n---$/g, ""));
  assert.deepEqual(parsed, {
    title: 'Road "Cows": A Study',
    description: "Warning cows from around the world",
    author: "Hans Gerwitz",
    pubDate: "Tue, 20 Oct 2026 00:00:00 GMT",
    link: "https://example.com/cows",
    urlPrev: "/projects/prev/index.md",
    urlNext: "/projects/next/index.md",
    image: "https://hans.gerwitz.com/projects/road-cows/preview.png",
  });
});

test("normalizes Markdown bodies without corrupting code blocks, image captions, or non-HTML schemes", () =>
{
  const routes = new Set(["/", "/notes/", "/site/design/tree/", "/projects/the-artificial/toicon/"]);
  const source = [
    "---",
    "title: Example",
    "---",
    "",
    '<div class="web-badge"><img src="data:image/gif;base64,AAAA" alt="badge"></div>',
    "",
    "Over {{ collections.all | length | round(-2) }} pages.[^logo] Visit [notes](/notes) and [to \\[icon\\]](./the-artificial/toicon/).",
    "",
    "[^logo]: {% tree 99 %}",
    "",
    "![Dad at the [Freedom Train](https://en.wikipedia.org/wiki/Train_(1975))](./photo.jpg)",
    "",
    '<figure><img src="./cows.png" alt="Cows"><figcaption>Caption (<a href="./cows.svg">SVG</a>)</figcaption></figure>',
    "",
    "<blockquote><p> Protect <strong>Earth</strong>. </p><footer>Jeff Bezos, <cite><a href=\"https://example.com/talk\">May 9</a></cite></footer></blockquote>",
    "",
    "> A plain quote",
    "> -- Umberto Eco",
    "",
    'Send <a href="&#109;&#097;&#105;&#108;&#116;&#111;:&#104;&#097;&#110;&#115;&#064;&#103;&#101;&#114;&#119;&#105;&#116;&#122;&#046;&#099;&#111;&#109;">email</a> or visit <gemini://hans.gerwitz.com/capsule/>.',
    "",
    "```html",
    '<div class="keep-me"><a href="/notes">untouched</a></div>',
    "```",
  ].join("\n");

  const collections = {
    all: new Array(2134),
    markdownPages: Array.from(routes, (url) => ({ url, data: {} })),
  };
  const output = bonbonBody(source, "/projects/", collections);

  assert.doesNotMatch(output, /data:image\/gif/);
  assert.doesNotMatch(output, /\[\^logo\]/);
  assert.doesNotMatch(output, /\{%/);
  assert.match(output, /Over 2100 pages\. Visit \[notes\]\(\/notes\/index\.md\) and \[to \\\[icon\\\]\]\(\/projects\/the-artificial\/toicon\/index\.md\)\./);
  assert.match(output, /!\[Dad at the \[Freedom Train\]\(https:\/\/en\.wikipedia\.org\/wiki\/Train_\(1975\)\)\]\(\/projects\/photo\.jpg\)/);
  assert.match(output, /!\[Cows\]\(\/projects\/cows\.png\)\n\nCaption \(\[SVG\]\(\/projects\/cows\.svg\)\)/);
  assert.match(output, /> Protect \*\*Earth\*\*\.\n>\n> — Jeff Bezos, \*\[May 9\]\(https:\/\/example\.com\/talk\)\*/);
  assert.match(output, /> A plain quote\n> — Umberto Eco/);
  assert.match(output, /\[email\]\(mailto:hans@gerwitz\.com\)/);
  assert.match(output, /\[gemini:\/\/hans\.gerwitz\.com\/capsule\/\]\(gemini:\/\/hans\.gerwitz\.com\/capsule\/\)/);
  assert.match(output, /```html\n<div class="keep-me"><a href="\/notes">untouched<\/a><\/div>\n```/);
});

test("co-located index.md files do not mark leaf pages as directories", () =>
{
  const handlers = new Map();
  const filters = new Map();

  directoriesPlugin({
    on: (event, handler) => handlers.set(event, handler),
    addFilter: (name, filter) => filters.set(name, filter),
  });

  handlers.get("eleventy.contentMap")({
    inputPathToUrl: {
      "./src/ideas/index.njk": ["/ideas/"],
      "./src/ideas/science.md": ["/ideas/science/"],
      "./src/_markdown/pages.njk": ["/ideas/science/index.md", "/2026/10/07/gemposts.md"],
    },
  });

  const isDirectory = filters.get("isdirectory");
  assert.equal(isDirectory("/ideas/"), true);
  assert.equal(isDirectory("/ideas/science/"), false);
  assert.equal(isDirectory("/2026/10/07/"), true);
});

test("generates valid OPML 2.0 table of contents with escaped titles and Markdown URLs", () =>
{
  const collections = {
    writing: [
      {
        date: new Date("2026-10-07T00:00:00Z"),
        fileSlug: "gemposts",
        url: "/2026/10/07/gemposts.html",
        data: { title: 'Posts & "Formats" <1>' },
      },
    ],
    knownTopics: [
      { title: "Design & Craft", url: "/topics/design/" },
    ],
    markdownPages: [
      {
        url: "/about/flaws/",
        fileSlug: "flaws",
        data: { title: "Quirks", tags: ["about"] },
      },
      {
        url: "/weeks/2740/",
        fileSlug: "2740",
        inputPath: "./src/weeks/2026/2740.md",
        data: { title: "Week 2740", tags: ["weeknotes"], week: { date: new Date("2026-09-07T00:00:00Z") } },
      },
    ],
  };

  const opml = buildTocOpml(collections, new Date("2026-12-04T10:00:00Z"));
  const document = new DOMParser().parseFromString(opml, "text/xml");
  const outlines = Array.from(document.querySelectorAll("outline"));

  assert.equal(document.querySelector("opml")?.getAttribute("version"), "2.0");
  assert.equal(document.querySelector("head > title")?.textContent, "hans.gerwitz.com");
  assert.ok(outlines.some((node) =>
    node.getAttribute("text") === 'Posts & "Formats" <1>'
    && node.getAttribute("url") === "https://hans.gerwitz.com/2026/10/07/gemposts.md"));
  assert.ok(outlines.some((node) =>
    node.getAttribute("text") === "Week 2740"
    && node.getAttribute("url") === "https://hans.gerwitz.com/weeks/2740/index.md"));
  assert.ok(outlines.some((node) =>
    node.getAttribute("text") === "Quirks"
    && node.getAttribute("url") === "https://hans.gerwitz.com/about/flaws/index.md"));
});

test("lists direct unlinked Markdown children without duplicating links already in the body", () =>
{
  const collections = {
    markdownPages: [
      { url: "/lists/", fileSlug: "lists", data: { title: "Lists" } },
      { url: "/lists/things/", fileSlug: "things", data: { title: "Stuff" } },
      { url: "/lists/things/boombox/", fileSlug: "boombox", data: { title: "Boombox" } },
      { url: "/lists/games/", fileSlug: "games", data: { title: "Games" } },
    ],
  };

  const children = directMarkdownChildren("/lists/", collections, "- [Stuff](/lists/things/index.md)");
  assert.deepEqual(children, [{ title: "Games", url: "/lists/games/index.md" }]);
  assert.equal(hasMarkdownTwin("/lists/games/", collections), true);
  assert.equal(hasMarkdownTwin("/toys/orbital/", collections), false);
});

test("Eleventy emits co-located BonBon Markdown, prev/next links, and HTML alternate tags", async (context) =>
{
  const directory = await mkdtemp(path.join(tmpdir(), "hgc-bonbon-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const input = path.join(directory, "src");
  const output = path.join(directory, "_site");

  const save = async (filename, body) =>
  {
    const destination = path.join(input, filename);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, body);
  };
  const copy = async (filename) =>
  {
    const destination = path.join(input, filename);
    await mkdir(path.dirname(destination), { recursive: true });
    await cp(new URL(`../src/${filename}`, import.meta.url), destination);
  };

  await writeFile(path.join(directory, "package.json"), '{"type":"module"}\n');
  await Promise.all([
    copy("_layouts/base.njk"),
    copy("_layouts/writing.njk"),
    copy("_layouts/page.njk"),
    copy("_layouts/markdown.njk"),
    copy("_includes/header.njk"),
    copy("_includes/footer.njk"),
    copy("_includes/content-meta.njk"),
    copy("_markdown/_markdown.11tydata.js"),
    copy("_markdown/pages.njk"),
    save("writing/writing.json", JSON.stringify({
      layout: "writing",
      markdown: true,
      tags: ["writing", "searchable"],
    })),
    save("topics/design.md", "---\ntitle: Design\nlayout: page\ntags: [topics]\ntopicSlug: design\n---\n"),
    save("writing/2026-10-01-first.md", "---\ntitle: First Post\ntopics: [design]\n---\n\nRead [second](/2026/10/02/second.html) or [toy](/toys/demo/).\n"),
    save("writing/2026-10-02-second.md", "---\ntitle: Second Post\n---\n\nBack to [first](/2026/10/01/first.html).\n"),
    save("writing/2026-10-03-excluded.md", "---\ntitle: Excluded Post\nmarkdown: false\n---\n\nHTML only.\n"),
    save("toys/demo/index.md", "---\ntitle: Demo Toy\nlayout: page\n---\n\nInteractive toy.\n"),
  ]);

  let collectedUrls = [];
  const eleventy = new Eleventy(input, output, {
    configPath: false,
    config: (eleventyConfig) =>
    {
      eleventyConfig.setQuietMode(true);
      eleventyConfig.setDataDeepMerge(true);
      eleventyConfig.setIncludesDirectory("_includes");
      eleventyConfig.setLayoutsDirectory("_layouts");
      eleventyConfig.setHtmlTemplateEngine("njk");
      eleventyConfig.setMarkdownTemplateEngine("njk");
      eleventyConfig.setTemplateFormats(["md", "njk", "11ty.js"]);
      eleventyConfig.addPlugin(collectionsPlugin);
      eleventyConfig.addPlugin(filtersPlugin);
      eleventyConfig.addPlugin(directoriesPlugin);
      eleventyConfig.addShortcode("tree", () => "");
      eleventyConfig.addGlobalData("generated", () => new Date("2026-12-04T10:00:00Z"));
      eleventyConfig.addCollection("probeAll", (collection) =>
      {
        collectedUrls = collection.getAll().map((item) => item.url);
        return [];
      });
    },
  });

  await eleventy.write();

  const firstMd = await readFile(path.join(output, "2026/10/01/first.md"), "utf8");
  const secondMd = await readFile(path.join(output, "2026/10/02/second.md"), "utf8");
  const firstMeta = load(firstMd.match(/^---\n([\s\S]*?)\n---/)[1]);
  const secondMeta = load(secondMd.match(/^---\n([\s\S]*?)\n---/)[1]);

  assert.equal(firstMeta.title, "First Post");
  assert.equal(firstMeta.urlPrev, undefined);
  assert.equal(firstMeta.urlNext, "/2026/10/02/second.md");
  assert.equal(secondMeta.urlPrev, "/2026/10/01/first.md");
  assert.equal(secondMeta.urlNext, undefined);
  assert.match(firstMd, /# First Post\n\nRead \[second\]\(\/2026\/10\/02\/second\.md\) or \[toy\]\(\/toys\/demo\/\)\./);
  assert.match(firstMd, /Posted to \[Design\]\(\/topics\/design\/index\.md\)/);

  const firstHtml = parseHTML(await readFile(path.join(output, "2026/10/01/first.html"), "utf8")).document;
  const excludedHtml = parseHTML(await readFile(path.join(output, "2026/10/03/excluded.html"), "utf8")).document;
  const toyHtml = parseHTML(await readFile(path.join(output, "toys/demo/index.html"), "utf8")).document;

  assert.equal(
    firstHtml.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute("href"),
    "/2026/10/01/first.md",
  );
  assert.equal(excludedHtml.querySelector('link[rel="alternate"][type="text/markdown"]'), null);
  assert.equal(toyHtml.querySelector('link[rel="alternate"][type="text/markdown"]'), null);
  await assert.rejects(readFile(path.join(output, "2026/10/03/excluded.md"), "utf8"), { code: "ENOENT" });
  await assert.rejects(readFile(path.join(output, "toys/demo/index.md"), "utf8"), { code: "ENOENT" });
  assert.ok(collectedUrls.every((url) => !String(url).endsWith(".md")));
});
