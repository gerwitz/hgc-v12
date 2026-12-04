import { dump } from "js-yaml";
import { parseHTML } from "linkedom";

import { getPublicationDate, parseDate } from "./content-feed.js";
import { socialImageUrl } from "./filters/image-metadata.js";
import { normalizeUrl } from "./urls.js";

export const SITE_ORIGIN = "https://hans.gerwitz.com";
export const SITE_AUTHOR = "Hans Gerwitz";

export const WRITING_CATEGORIES = ["personal", "work", "culture", "meta"];

export const STATIC_MARKDOWN_ROUTES = [
  "/",
  "/writing/",
  ...WRITING_CATEGORIES.map((category) => `/writing/${category}/`),
  "/notes/",
  "/weeks/",
  "/ideas/",
  "/topics/",
  "/projects/bears/devlog/",
  "/projects/hexmap/devlog/",
  "/sitemap/",
];

const INTERNAL_HOSTS = new Set([
  "hans.gerwitz.com",
  "www.hans.gerwitz.com",
]);

const cachedRoutesByCollections = new WeakMap();

const BLOCK_HTML_TAG = /^(\s*)<(figure|blockquote|aside|div|table|p|ul|ol|dl|style|script)\b/i;

export const markdownPath = (url) =>
{
  if (typeof url !== "string" || !url)
  {
    return "";
  }

  const suffixIndex = url.search(/[?#]/);
  const pathname = suffixIndex === -1 ? url : url.slice(0, suffixIndex);
  const suffix = suffixIndex === -1 ? "" : url.slice(suffixIndex);

  if (!pathname || pathname === "/")
  {
    return `/index.md${suffix}`;
  }

  if (pathname.endsWith("/"))
  {
    return `${pathname}index.md${suffix}`;
  }

  return `${pathname.replace(/\.[^/.]+$/, "")}.md${suffix}`;
};

export const markdownUrl = (url, origin = SITE_ORIGIN) =>
{
  return new URL(markdownPath(url), origin).href;
};

export const getMarkdownRoutes = (collections = {}) =>
{
  if (collections && typeof collections === "object" && cachedRoutesByCollections.has(collections))
  {
    return cachedRoutesByCollections.get(collections);
  }

  const routes = new Set(STATIC_MARKDOWN_ROUTES);

  for (const entry of collections.markdownPages || [])
  {
    if (typeof entry.url === "string" && entry.url)
    {
      routes.add(entry.url);
    }
  }

  for (const topic of collections.allTopics || [])
  {
    if (typeof topic.url === "string" && topic.url)
    {
      routes.add(topic.url);
    }
  }

  if (collections && typeof collections === "object" && Array.isArray(collections.markdownPages))
  {
    cachedRoutesByCollections.set(collections, routes);
  }

  return routes;
};

export const hasMarkdownTwin = (url, collections = {}) =>
{
  if (typeof url !== "string" || !url)
  {
    return false;
  }

  return getMarkdownRoutes(collections).has(url);
};

export const resolveMarkdownHref = (href, sourceUrl = "/", collectionsOrRoutes = new Set()) =>
{
  const markdownRoutes = collectionsOrRoutes instanceof Set
    ? collectionsOrRoutes
    : getMarkdownRoutes(collectionsOrRoutes);

  if (typeof href !== "string")
  {
    return "";
  }

  const trimmed = href.trim();

  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//"))
  {
    return trimmed;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed))
  {
    let parsed;
    try
    {
      parsed = new URL(trimmed);
    }
    catch
    {
      return trimmed;
    }

    if (!["http:", "https:"].includes(parsed.protocol) || !INTERNAL_HOSTS.has(parsed.hostname))
    {
      return trimmed;
    }

    const normalized = new URL(normalizeUrl(parsed.href));

    if (markdownRoutes.has(normalized.pathname))
    {
      return `${markdownPath(normalized.pathname)}${normalized.search}${normalized.hash}`;
    }

    return `${normalized.pathname}${normalized.search}${normalized.hash}`;
  }

  let resolved;
  try
  {
    const base = new URL(sourceUrl || "/", SITE_ORIGIN);
    resolved = new URL(trimmed, base);
  }
  catch
  {
    return trimmed;
  }

  const normalizedPath = normalizeUrl(`${resolved.pathname}${resolved.search}${resolved.hash}`);
  const normalizedUrl = new URL(normalizedPath, SITE_ORIGIN);

  if (markdownRoutes.has(normalizedUrl.pathname))
  {
    return `${markdownPath(normalizedUrl.pathname)}${normalizedUrl.search}${normalizedUrl.hash}`;
  }

  return `${normalizedUrl.pathname}${normalizedUrl.search}${normalizedUrl.hash}`;
};

const resolveAssetSrc = (src, sourceUrl = "/") =>
{
  if (typeof src !== "string")
  {
    return "";
  }

  const trimmed = src.trim();

  if (!trimmed || trimmed.startsWith("data:") || /^[a-z][a-z0-9+.-]*:/i.test(trimmed))
  {
    if (/^https?:\/\//i.test(trimmed))
    {
      try
      {
        const parsed = new URL(trimmed);

        if (INTERNAL_HOSTS.has(parsed.hostname))
        {
          return `${parsed.pathname}${parsed.search}${parsed.hash}`;
        }
      }
      catch
      {
        return trimmed;
      }
    }

    return trimmed;
  }

  try
  {
    const resolved = new URL(trimmed, new URL(sourceUrl || "/", SITE_ORIGIN));
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  }
  catch
  {
    return trimmed;
  }
};

export const bonbonFrontMatter = (options = {}) =>
{
  const {
    entry,
    title,
    description,
    date,
    gitDates = {},
    generated,
    image,
    link,
    urlPrev,
    urlNext,
  } = options;

  const fields = {};
  const resolvedTitle = title ?? entry?.data?.title ?? entry?.fileSlug;
  const resolvedDescription = description ?? entry?.data?.description ?? entry?.data?.subtitle;
  const resolvedDate = entry
    ? (getPublicationDate(entry, gitDates) || parseDate(date) || parseDate(generated))
    : (parseDate(date) || parseDate(generated));
  const sharingImage = image ?? entry?.data?.sharing?.image;
  const resolvedLink = link ?? entry?.data?.external;

  if (resolvedTitle)
  {
    fields.title = String(resolvedTitle);
  }

  if (resolvedDescription)
  {
    fields.description = String(resolvedDescription);
  }

  fields.author = SITE_AUTHOR;

  if (resolvedDate)
  {
    fields.pubDate = resolvedDate.toUTCString();
  }

  if (resolvedLink)
  {
    fields.link = String(resolvedLink);
  }

  if (urlPrev ?? entry?.urlPrev)
  {
    fields.urlPrev = String(urlPrev ?? entry.urlPrev);
  }

  if (urlNext ?? entry?.urlNext)
  {
    fields.urlNext = String(urlNext ?? entry.urlNext);
  }

  if (sharingImage)
  {
    fields.image = socialImageUrl(sharingImage, entry?.url || "/");
  }

  const yaml = dump(fields, {
    lineWidth: -1,
    noRefs: true,
    quotingType: '"',
  }).trimEnd();

  return `---\n${yaml}\n---`;
};

const stripFrontMatter = (source) =>
{
  return String(source ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n?/, "");
};

// Protect fenced code blocks and inline code spans before link/HTML transforms.
const protectCodeSegments = (text) =>
{
  const segments = [];
  const stash = (match) =>
  {
    const token = `\u0000BONBONCODE${segments.length}\u0000`;
    segments.push(match);
    return token;
  };

  const withoutFences = text.replace(/^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n {0,3}\2[ \t]*$/gm, stash);
  const withoutInline = withoutFences.replace(/(`+)([^\n]*?)\1/g, stash);

  return {
    text: withoutInline,
    restore: (input) => input.replace(/\u0000BONBONCODE(\d+)\u0000/g, (_, index) => segments[Number(index)]),
  };
};

const renderHtmlNode = (node, context) =>
{
  if (node.nodeType === 3)
  {
    return node.textContent.replace(/[ \t\r\n]+/g, " ");
  }

  if (node.nodeType !== 1)
  {
    return "";
  }

  const tag = node.localName;

  if (tag === "style" || tag === "script")
  {
    return "";
  }

  const renderChildren = () => Array.from(node.childNodes)
    .map((child) => renderHtmlNode(child, context))
    .join("");

  switch (tag)
  {
    case "a":
    {
      const label = renderChildren().trim();
      const href = node.getAttribute("href");

      if (!label)
      {
        return "";
      }

      if (!href)
      {
        return label;
      }

      return `[${label}](${resolveMarkdownHref(href, context.sourceUrl, context.markdownRoutes)})`;
    }
    case "img":
    {
      const src = node.getAttribute("src") || "";

      if (!src || src.startsWith("data:"))
      {
        return "";
      }

      const alt = (node.getAttribute("alt") || node.getAttribute("title") || "").trim();
      return `\n\n![${alt}](${resolveAssetSrc(src, context.sourceUrl)})\n\n`;
    }
    case "figure":
    {
      const image = node.querySelector("img");
      const captionNode = node.querySelector("figcaption, .note, .margin");
      const parts = [];

      if (image)
      {
        const imgMarkdown = renderHtmlNode(image, context).trim();

        if (imgMarkdown)
        {
          parts.push(imgMarkdown);
        }

        if (captionNode)
        {
          const caption = Array.from(captionNode.childNodes)
            .map((child) => renderHtmlNode(child, context))
            .join("")
            .trim();

          if (caption)
          {
            parts.push(caption);
          }
        }

        return parts.length ? `\n\n${parts.join("\n\n")}\n\n` : "";
      }

      return `\n\n${renderChildren().trim()}\n\n`;
    }
    case "blockquote":
    {
      const paragraphs = [];
      const attributions = [];

      for (const child of Array.from(node.childNodes))
      {
        if (child.nodeType === 1 && child.localName === "footer")
        {
          const text = Array.from(child.childNodes)
            .map((grandchild) => renderHtmlNode(grandchild, context))
            .join("")
            .trim();

          if (text)
          {
            attributions.push(text);
          }
        }
        else
        {
          const text = renderHtmlNode(child, context).trim();

          if (text)
          {
            paragraphs.push(text);
          }
        }
      }

      const quoted = paragraphs
        .join("\n\n")
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      const attributionLines = attributions.map((item) => `> — ${item}`).join("\n");

      return `\n\n${[quoted, attributionLines].filter(Boolean).join("\n>\n")}\n\n`;
    }
    case "strong":
    case "b":
    {
      const inner = renderChildren().trim();
      return inner ? `**${inner}**` : "";
    }
    case "em":
    case "i":
    case "cite":
    {
      const inner = renderChildren().trim();
      return inner ? `*${inner}*` : "";
    }
    case "code":
    case "kbd":
    {
      const inner = node.textContent.trim();
      return inner ? `\`${inner}\`` : "";
    }
    case "br":
      return "\n";
    case "li":
    {
      const inner = renderChildren().trim();
      return inner ? `- ${inner}\n` : "";
    }
    case "p":
    case "div":
    case "aside":
    case "section":
    case "ul":
    case "ol":
    {
      const inner = renderChildren().trim();
      return inner ? `\n\n${inner}\n\n` : "";
    }
    default:
      return renderChildren();
  }
};

const convertHtmlFragment = (html, context) =>
{
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  return Array.from(document.body.childNodes)
    .map((node) => renderHtmlNode(node, context))
    .join("");
};

const convertHtmlInMarkdown = (text, context) =>
{
  if (!/<[a-zA-Z/]/.test(text))
  {
    return text;
  }

  // First convert multi-line HTML blocks starting at the beginning of a line.
  const lines = text.split("\n");
  const outputLines = [];
  let index = 0;

  while (index < lines.length)
  {
    const match = lines[index].match(BLOCK_HTML_TAG);

    if (!match)
    {
      outputLines.push(lines[index]);
      index += 1;
      continue;
    }

    const tagName = match[2].toLowerCase();
    const openPattern = new RegExp(`<${tagName}\\b[^>]*>`, "gi");
    const closePattern = new RegExp(`</${tagName}\\s*>`, "gi");
    let depth = 0;
    const blockLines = [];

    while (index < lines.length)
    {
      const current = lines[index];
      blockLines.push(current);
      depth += (current.match(openPattern) || []).length;
      depth -= (current.match(closePattern) || []).length;
      index += 1;

      if (depth <= 0)
      {
        break;
      }
    }

    const converted = convertHtmlFragment(blockLines.join("\n"), context).trim();

    if (converted)
    {
      outputLines.push("", converted, "");
    }
  }

  // Next convert inline HTML elements on remaining Markdown lines.
  let remaining = outputLines.join("\n");

  remaining = remaining.replace(/<a\b[^>]*>[\s\S]*?<\/a\s*>/gi, (fragment) =>
    convertHtmlFragment(fragment, context));
  remaining = remaining.replace(/<img\b[^>]*>/gi, (fragment) =>
    convertHtmlFragment(fragment, context));
  remaining = remaining.replace(/<(span|strong|b|em|i|cite|code|kbd)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, (fragment) =>
    convertHtmlFragment(fragment, context));
  remaining = remaining.replace(/<br\s*\/?>/gi, "\n");
  // Strip any leftover orphan HTML tags (e.g. stray closing </a>).
  remaining = remaining.replace(/<\/?[a-zA-Z][^>\n]*>/g, "");

  return remaining;
};

const findClosingBracket = (text, openIndex) =>
{
  let depth = 0;

  for (let index = openIndex; index < text.length; index += 1)
  {
    if (text[index] === "\\")
    {
      index += 1;
      continue;
    }

    if (text[index] === "[")
    {
      depth += 1;
    }
    else if (text[index] === "]")
    {
      depth -= 1;

      if (depth === 0)
      {
        return index;
      }
    }
  }

  return -1;
};

const findClosingParen = (text, openIndex) =>
{
  let depth = 0;
  let quote = null;

  for (let index = openIndex; index < text.length; index += 1)
  {
    const character = text[index];

    if (character === "\\")
    {
      index += 1;
      continue;
    }

    if (quote)
    {
      if (character === quote)
      {
        quote = null;
      }
      continue;
    }

    if (character === '"' || character === "'")
    {
      quote = character;
      continue;
    }

    if (character === "(")
    {
      depth += 1;
    }
    else if (character === ")")
    {
      depth -= 1;

      if (depth === 0)
      {
        return index;
      }
    }
  }

  return -1;
};

const rewriteDestination = (rawDestination, isImage, context) =>
{
  const trimmed = rawDestination.trim();
  const titleMatch = trimmed.match(/^(\S+)(\s+(?:"[^"]*"|'[^']*'))$/);
  const target = titleMatch ? titleMatch[1] : trimmed;
  const titleSuffix = titleMatch ? titleMatch[2] : "";
  const unwrapped = target.startsWith("<") && target.endsWith(">")
    ? target.slice(1, -1)
    : target;

  const rewritten = isImage
    ? resolveAssetSrc(unwrapped, context.sourceUrl)
    : resolveMarkdownHref(unwrapped, context.sourceUrl, context.markdownRoutes);

  return `${rewritten}${titleSuffix}`;
};

// Rewrite balanced Markdown [label](dest) and ![alt](src), including links nested inside image captions.
const rewriteMarkdownLinks = (text, context) =>
{
  let output = "";
  let index = 0;

  while (index < text.length)
  {
    const isImage = text[index] === "!" && text[index + 1] === "[";
    const isLink = text[index] === "[" && text[index + 1] !== "^";

    if (!isImage && !isLink)
    {
      if (text[index] === "\\")
      {
        output += text.slice(index, index + 2);
        index += 2;
        continue;
      }

      output += text[index];
      index += 1;
      continue;
    }

    const bracketOpen = isImage ? index + 1 : index;
    const bracketClose = findClosingBracket(text, bracketOpen);

    if (bracketClose === -1 || text[bracketClose + 1] !== "(")
    {
      output += text[index];
      index += 1;
      continue;
    }

    const parenClose = findClosingParen(text, bracketClose + 1);

    if (parenClose === -1)
    {
      output += text[index];
      index += 1;
      continue;
    }

    const rawLabel = text.slice(bracketOpen + 1, bracketClose);
    const rawDestination = text.slice(bracketClose + 2, parenClose);
    const rewrittenLabel = isImage ? rewriteMarkdownLinks(rawLabel, context) : rawLabel;
    const rewrittenDest = rewriteDestination(rawDestination, isImage, context);

    output += `${isImage ? "!" : ""}[${rewrittenLabel}](${rewrittenDest})`;
    index = parenClose + 1;
  }

  return output.replace(/^(\s*\[(?!\^)([^\]]+)\]:\s*)(\S+)(.*)$/gm, (_, prefix, _id, target, rest) =>
  {
    const isImageAsset = /\.(?:png|jpe?g|gif|svg|webp)(?:[?#]|$)/i.test(target);
    const rewritten = isImageAsset
      ? resolveAssetSrc(target, context.sourceUrl)
      : resolveMarkdownHref(target, context.sourceUrl, context.markdownRoutes);

    return `${prefix}${rewritten}${rest}`;
  });
};

const cleanNunjucksConstructs = (text, collections = {}) =>
{
  const pageCount = Math.round(((collections.all || []).length) / 100) * 100;
  let cleaned = text.replace(/\{\{\s*collections\.all\s*\|\s*length\s*\|\s*round\(-2\)\s*\}\}/g,
    pageCount ? String(pageCount) : "hundreds of");

  // Drop decorative SVG-only footnotes (such as {% tree %} and inline SVG includes) and their markers.
  const removedFootnotes = new Set();
  cleaned = cleaned.replace(/^\[\^([^\]]+)\]:\s*\{%[\s\S]*?%\}[ \t]*$/gm, (_, id) =>
  {
    removedFootnotes.add(id);
    return "";
  });

  for (const id of removedFootnotes)
  {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`\\[\\^${escaped}\\]`, "g"), "");
  }

  return cleaned
    .replace(/\{%[\s\S]*?%\}/g, "")
    .replace(/\{\{[\s\S]*?\}\}/g, "");
};

export const bonbonBody = (source, sourceUrl = "/", collections = {}) =>
{
  const markdownRoutes = collections instanceof Set ? collections : getMarkdownRoutes(collections);
  const context = { markdownRoutes, sourceUrl };
  const withoutFrontMatter = stripFrontMatter(source);
  const protectedCode = protectCodeSegments(withoutFrontMatter);

  let body = protectedCode.text;
  body = body.replace(/<!--[\s\S]*?-->/g, "");
  body = cleanNunjucksConstructs(body, collections instanceof Set ? {} : collections);

  // Convert angle-bracket URI autolinks to explicit Markdown links so HTML stripping never drops them.
  body = body.replace(/<((?:https?|gemini|mailto):[^>\s]+)>/gi, (_, uri) =>
  {
    return `[${uri}](${resolveMarkdownHref(uri, sourceUrl, markdownRoutes)})`;
  });

  body = convertHtmlInMarkdown(body, context);
  body = rewriteMarkdownLinks(body, context);
  body = body.replace(/^(\s*>\s*)--\s+/gm, "$1— ");
  body = protectedCode.restore(body);

  return body
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

export const directMarkdownChildren = (parentUrl, collections = {}, bodyMarkdown = "") =>
{
  if (typeof parentUrl !== "string" || !parentUrl.endsWith("/") || parentUrl === "/")
  {
    return [];
  }

  const children = [];

  for (const item of collections.markdownPages || [])
  {
    if (typeof item.url !== "string" || item.url === parentUrl || !item.url.startsWith(parentUrl))
    {
      continue;
    }

    const remainder = item.url.slice(parentUrl.length);
    const slashIndex = remainder.indexOf("/");

    if (slashIndex !== remainder.length - 1)
    {
      continue;
    }

    const mdHref = markdownPath(item.url);

    if (bodyMarkdown && (bodyMarkdown.includes(`(${mdHref}`) || bodyMarkdown.includes(`(${item.url}`)))
    {
      continue;
    }

    children.push({
      title: item.data.title || item.fileSlug,
      url: mdHref,
    });
  }

  return children.sort((first, second) => first.title.localeCompare(second.title));
};

const escapeXml = (value) =>
{
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const renderOpmlOutline = (node, indent = "\t\t") =>
{
  const attributes = [`text="${escapeXml(node.text)}"`];

  if (node.type)
  {
    attributes.push(`type="${escapeXml(node.type)}"`);
  }

  if (node.name)
  {
    attributes.push(`name="${escapeXml(node.name)}"`);
  }

  if (node.url)
  {
    attributes.push(`url="${escapeXml(node.url)}"`);
  }

  if (!node.children?.length)
  {
    return `${indent}<outline ${attributes.join(" ")} />`;
  }

  const childLines = node.children.map((child) => renderOpmlOutline(child, `${indent}\t`));
  return `${indent}<outline ${attributes.join(" ")}>\n${childLines.join("\n")}\n${indent}</outline>`;
};

const groupEntriesByYear = (entries, getYear, mapEntry) =>
{
  const groups = new Map();

  for (const entry of entries)
  {
    const year = String(getYear(entry));
    const list = groups.get(year) || [];
    list.push(mapEntry(entry));
    groups.set(year, list);
  }

  return Array.from(groups.entries())
    .sort(([firstYear], [secondYear]) => Number(secondYear) - Number(firstYear))
    .map(([year, children]) => ({
      text: year,
      children,
    }));
};

const sectionTreeNodes = (prefix, collections = {}, extraNodes = []) =>
{
  const items = (collections.markdownPages || [])
    .filter((item) => typeof item.url === "string" && item.url.startsWith(prefix) && item.url !== prefix)
    .map((item) => ({
      text: item.data.title || item.fileSlug,
      url: markdownUrl(item.url),
    }));

  return [...items, ...extraNodes]
    .sort((first, second) => first.text.localeCompare(second.text));
};

export const buildTocOpml = (collections = {}, generated = new Date()) =>
{
  const writing = (collections.writing || []).slice().reverse();
  const weeknotes = (collections.markdownPages || [])
    .filter((item) => (item.data.tags || []).includes("weeknotes"))
    .slice()
    .sort((first, second) => Number(second.fileSlug) - Number(first.fileSlug));
  const topics = (collections.knownTopics || []).map((topic) => ({
    text: topic.title,
    url: markdownUrl(topic.url),
  }));

  const outlines = [
    {
      text: "Home",
      url: markdownUrl("/"),
    },
    {
      text: "Writing",
      url: markdownUrl("/writing/"),
      children: groupEntriesByYear(
        writing,
        (post) => post.date.getUTCFullYear(),
        (post) => ({
          text: post.data.title || post.fileSlug,
          url: markdownUrl(post.url),
        }),
      ),
    },
    {
      text: "Notes",
      url: markdownUrl("/notes/"),
    },
    {
      text: "Weeknotes",
      url: markdownUrl("/weeks/"),
      children: groupEntriesByYear(
        weeknotes,
        (week) => week.data.week?.date
          ? new Date(week.data.week.date).getUTCFullYear()
          : week.inputPath.split("/").at(-2),
        (week) => ({
          text: week.data.title || `Week ${week.fileSlug}`,
          url: markdownUrl(week.url),
        }),
      ),
    },
    {
      text: "Topics",
      url: markdownUrl("/topics/"),
      children: topics,
    },
    {
      text: "Projects",
      url: markdownUrl("/projects/"),
      children: sectionTreeNodes("/projects/", collections, [
        { text: "Bears Devlog", url: markdownUrl("/projects/bears/devlog/") },
        { text: "Hexmap: Devlog", url: markdownUrl("/projects/hexmap/devlog/") },
      ]),
    },
    {
      text: "Ideas",
      url: markdownUrl("/ideas/"),
      children: sectionTreeNodes("/ideas/", collections),
    },
    {
      text: "Lists",
      url: markdownUrl("/lists/"),
      children: sectionTreeNodes("/lists/", collections),
    },
    {
      text: "About",
      url: markdownUrl("/about/"),
      children: sectionTreeNodes("/about/", collections),
    },
    {
      text: "This Site",
      url: markdownUrl("/site/"),
      children: sectionTreeNodes("/site/", collections),
    },
  ];

  const modified = (parseDate(generated) || new Date()).toUTCString();
  const body = outlines.map((node) => renderOpmlOutline(node)).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "\t<head>",
    "\t\t<title>hans.gerwitz.com</title>",
    `\t\t<dateModified>${escapeXml(modified)}</dateModified>`,
    "\t</head>",
    "\t<body>",
    body,
    "\t</body>",
    "</opml>",
    "",
  ].join("\n");
};
