import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { geminiPostUrl } from "./collections/gemlog.js";
import { createMarkdownLibrary } from "./markdown.js";
import { getPreviewIconName } from "./shortcodes/previews.js";

const CONTENT_RECORDS_PATH = ".cache/content-records.json";
const CONTENT_RECORDS_VERSION = 2;

const EMBEDDING_INPUT_VERSION = 1;
const RELATIONSHIP_INPUT_VERSION = 1;
const PRESENTATION_INPUT_VERSION = 1;
const MAXIMUM_EMBEDDING_CHARACTERS = 12000;
const markdownLibrary = createMarkdownLibrary();

const hashValue = (value) => {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
};

const extractFrontMatter = (rawInput) => {
  const match = rawInput.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  return match ? match[1] : "";
};

const extractFrontMatterValue = (frontMatter, key) => {
  const match = frontMatter.match(new RegExp(`^${key}:\\s*["']?([^\\n"']+)["']?\\s*$`, "m"));
  return match ? match[1].trim() : null;
};

const extractCategories = (frontMatter) => {
  const blockMatch = frontMatter.match(/^categories:\s*\n((?:\s*-\s*.+\n?)+)/m);

  if (blockMatch)
  {
    return blockMatch[1]
      .split("\n")
      .map((line) => line.replace(/^\s*-\s*/, "").trim())
      .filter(Boolean);
  }

  const inlineMatch = frontMatter.match(/^categories:\s*\[([^\]]*)\]/m);
  return inlineMatch
    ? inlineMatch[1].split(",").map((category) => category.trim()).filter(Boolean)
    : [];
};

const removeFrontMatter = (rawInput) => {
  return rawInput.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "");
};

const extractArticleText = (rawInput) => {
  return removeFrontMatter(rawInput)
    .replace(/\{[%#][\s\S]*?[%#]\}/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/!?(\[[^\]]*\])\([^)]*\)/g, "$1")
    .replace(/[`*_>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const decodeHtml = (value) => {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
};

const stripHtml = (value) => {
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
};

const extractTitle = (content, inputPath) => {
  const headingMatch = content.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);

  if (headingMatch)
  {
    return stripHtml(headingMatch[1]);
  }

  return path.basename(inputPath, path.extname(inputPath));
};

const getKind = (inputPath) => {
  const segments = inputPath.split("/");
  return segments[2] || "page";
};

const normalizeTopics = (topics) => {
  if (!Array.isArray(topics))
  {
    return [];
  }

  return Array.from(new Set(
    topics
      .map((topic) => String(topic).trim().toLowerCase())
      .filter(Boolean),
  )).sort();
};

export const createContentRecord = (result, model) => {
  const frontMatter = extractFrontMatter(result.rawInput);
  const kind = getKind(result.inputPath);
  const categories = Array.isArray(result.data?.categories)
    ? result.data.categories
    : kind === "writing" ? extractCategories(frontMatter) : [];
  const isMarkdown = result.inputPath.endsWith(".md");
  const title = result.data?.title || extractTitle(result.content, result.inputPath);
  const searchBodyHtml = result.data?.searchBodyHtml || (isMarkdown
    ? markdownLibrary.render(removeFrontMatter(result.rawInput))
    : "");
  const text = result.data?.searchBodyHtml
    ? stripHtml(result.data.searchBodyHtml)
    : isMarkdown
      ? extractArticleText(result.rawInput)
      : result.data?.description || "";
  const topics = normalizeTopics(result.data?.topics);
  const embeddingText = [
    `Title: ${title}`,
    `Kind: ${kind}`,
    categories.length ? `Category: ${categories.join(", ")}` : "",
    `Content: ${text}`,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAXIMUM_EMBEDDING_CHARACTERS);
  const textHash = hashValue({
    embeddingText,
    model,
    version: EMBEDDING_INPUT_VERSION,
  });
  const relationshipHash = hashValue({
    textHash,
    topics,
    version: RELATIONSHIP_INPUT_VERSION,
  });
  const presentationHash = hashValue({
    date: result.data?.contentDate || null,
    description: result.data?.description || null,
    previewIconName: result.data?.previewIconName || "other",
    title,
    url: result.url,
    version: PRESENTATION_INPUT_VERSION,
    wordCount: result.data?.wordCount || null,
  });

  return {
    categories,
    contentDate: result.data?.contentDate || null,
    description: result.data?.description || null,
    embeddingText,
    inputPath: result.inputPath,
    kind,
    presentationHash,
    previewIconName: result.data?.previewIconName || "other",
    relationshipHash,
    searchBodyHtml,
    text,
    textHash,
    title,
    topics,
    url: result.url,
    wordCount: result.data?.wordCount || null,
  };
};

// Both build-time capture and standalone extraction use this eligibility manifest.
export const getContentMetadata = (collections) =>
{
  const searchableMarkdown = collections.searchable
    .filter((item) => item.inputPath.endsWith(".md"));
  const metadataOnlyPages = collections.all.filter((item) =>
  {
    return !item.inputPath.endsWith(".md")
      && item.url
      && (item.data.title || item.data.description || item.data.subtitle);
  });
  const gemposts = collections.all.filter((item) =>
  {
    return item.data.tags?.includes("gemposts") && item.data.draft !== true;
  });
  const itemsByUrl = new Map(
    [...searchableMarkdown, ...metadataOnlyPages, ...gemposts].map((item) =>
    {
      return [item.data.tags?.includes("gemposts") ? geminiPostUrl(item) : item.url, item];
    }),
  );

  return Array.from(itemsByUrl.entries()).map(([url, item]) =>
  {
    const isGempost = item.data.tags?.includes("gemposts");

    return {
      // Gemini-only sources are not returned by filesystem builds (permalink: false).
      ...(isGempost ? { inputPath: item.inputPath, rawInput: item.page.rawInput } : {}),
      categories: item.data.categories || [],
      contentDate: item.data.contentDate || (isGempost ? item.date : null),
      description: item.data.description || item.data.subtitle || null,
      previewIconName: getPreviewIconName(item),
      searchBodyHtml: item.data.searchBodyHtml || null,
      title: item.data.title || null,
      topics: item.data.topics || [],
      url,
      wordCount: item.data.wordCount || null,
    };
  });
};

export const createContentRecords = (results, metadata, model) =>
{
  const metadataByUrl = new Map(
    metadata.map((item) => [item.url, item]),
  );
  const outputCountsByInputPath = results.reduce((counts, result) => {
    counts.set(result.inputPath, (counts.get(result.inputPath) || 0) + 1);
    return counts;
  }, new Map());
  const isMetadataOnlyPage = (result) => {
    return !result.inputPath.endsWith(".md")
      && result.url
      && result.url !== "/search/"
      && outputCountsByInputPath.get(result.inputPath) === 1
      && typeof result.content === "string"
      && /<html[\s>]/i.test(result.content)
      && /<h1[\s>]/i.test(result.content);
  };

  const gempostResults = metadata
    .filter((item) => item.inputPath?.endsWith(".md") && item.url.startsWith("gemini:"))
    .map((item) => ({ ...item, content: "" }));

  return [...results, ...gempostResults]
    .filter((result) => metadataByUrl.has(result.url) || isMetadataOnlyPage(result))
    .filter((result) => typeof result.rawInput === "string" && typeof result.content === "string")
    .map((result) => {
      const frontMatter = extractFrontMatter(result.rawInput);
      const metadata = metadataByUrl.get(result.url) || {
        description: extractFrontMatterValue(frontMatter, "description")
          || extractFrontMatterValue(frontMatter, "subtitle"),
        url: result.url,
      };

      return createContentRecord({
        ...result,
        data: metadata,
      }, model);
    })
    .filter((record) => record.url && record.embeddingText);
};

// Related-content updates deliberately extract fresh sources rather than trust a prior build.
export const getContentRecords = async (model) =>
{
  const { default: Eleventy } = await import("@11ty/eleventy");
  const eleventy = new Eleventy("src", "_site", { configPath: ".eleventy.js" });
  const results = await eleventy.toJSON();
  const manifest = results.find((result) => result.inputPath.endsWith("search/records.json.11ty.js"));

  if (!manifest)
  {
    throw new Error("Could not find the canonical search-record manifest.");
  }

  return createContentRecords(results, JSON.parse(manifest.content), model);
};

export const readBuiltContentRecords = async (filePath = CONTENT_RECORDS_PATH) =>
{
  let artifact;

  try
  {
    artifact = JSON.parse(await readFile(filePath, "utf8"));
  }
  catch (error)
  {
    if (error.code === "ENOENT")
    {
      throw new Error(`Missing build content records at ${filePath}. Run a full Eleventy build before npm run search:index.`);
    }

    throw error;
  }

  if (artifact.version !== CONTENT_RECORDS_VERSION || !Array.isArray(artifact.records))
  {
    throw new Error(`Unsupported build content records at ${filePath}. Run a full Eleventy build to refresh them.`);
  }

  return artifact.records;
};

export default function contentRecordsPlugin(eleventyConfig, options = {})
{
  const { filePath = CONTENT_RECORDS_PATH } = options;
  // Built records feed Pagefind only, so ordinary builds need no embedding model.
  const model = process.env.EMBEDDING_MODEL;
  let collections;

  // Retain collection-item references so metadata is read after computed data resolves.
  eleventyConfig.addCollection("contentRecordSources", (collection) =>
  {
    collections = {
      all: collection.getAll(),
      searchable: collection.getFilteredByTag("searchable"),
    };
    return [];
  });

  eleventyConfig.on("eleventy.before", async ({ outputMode }) =>
  {
    if (outputMode === "fs")
    {
      // Failed or partial builds must not leave an older artifact looking current.
      await rm(filePath, { force: true });
    }
  });

  eleventyConfig.on("eleventy.after", async ({ outputMode, incremental, results }) =>
  {
    if (outputMode !== "fs" || incremental)
    {
      return;
    }

    const records = createContentRecords(results, getContentMetadata(collections), model);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify({ version: CONTENT_RECORDS_VERSION, records }));
  });
}
