import { existsSync } from "node:fs";
import path from "node:path";

import pluginRss from "@11ty/eleventy-plugin-rss";
import nbspFilter from "eleventy-nbsp-filter";

import { markdownPath } from "./eleventy/bonbon.js";
import collectionsPlugin from "./eleventy/collections.js";
import contentRecordsPlugin from "./eleventy/content-records.js";
import cssPlugin from "./eleventy/css.js";
import directoriesPlugin from "./eleventy/directories.js";
import filtersPlugin from "./eleventy/filters.js";
import markdownPlugin from "./eleventy/markdown.js";
import shortcodesPlugin from "./eleventy/shortcodes.js";
import staticAssetsPlugin from "./eleventy/static.js";
import urlsPlugin from "./eleventy/urls.js";

const INPUT_DIR = "src";
const MEDIA_PATH_PREFIX = "/media/";
const MEDIA_ORIGIN = process.env.MEDIA_ORIGIN;
const NBSP_MIN_WORDS = 2;
const NBSP_MAX_LENGTH = 12;
const DATED_CONTENT_PATH = /\/\d{4}-\d{2}-\d{2}-/;

export default function configure(eleventyConfig) {
  eleventyConfig.setQuietMode(true);
  eleventyConfig.setDataDeepMerge(true);
  eleventyConfig.addExtension("gmi", { key: "njk" });
  eleventyConfig.addExtension("typ", { key: "njk" });

  const middleware = [
    (request, response, next) =>
    {
      const url = new URL(request.url, "http://localhost");
      const accept = String(request.headers.accept || "");
      const wantsMarkdown = /(?:^|,)\s*text\/markdown\b/i.test(accept);

      if (wantsMarkdown && (url.pathname.endsWith("/") || url.pathname.endsWith(".html")))
      {
        const candidate = markdownPath(url.pathname);
        const candidateFile = path.join(process.cwd(), "_site", candidate.slice(1));

        if (existsSync(candidateFile))
        {
          request.url = `${candidate}${url.search}`;
          response.setHeader("Content-Type", "text/markdown; charset=utf-8");
          response.setHeader("Content-Location", candidate);
          response.setHeader("Vary", "Accept");
          next();
          return;
        }
      }

      if (url.pathname.endsWith(".md"))
      {
        response.setHeader("Content-Type", "text/markdown; charset=utf-8");
        response.setHeader("Content-Location", url.pathname);
        response.setHeader("Vary", "Accept");
      }
      else if (url.pathname.endsWith(".opml"))
      {
        response.setHeader("Content-Type", "text/x-opml; charset=utf-8");
      }

      next();
    },
  ];

  if (MEDIA_ORIGIN) {
    middleware.unshift((request, response, next) => {
      if (request.url.startsWith(MEDIA_PATH_PREFIX)) {
        const mediaPath = request.url.slice(MEDIA_PATH_PREFIX.length);
        const mediaUrl = new URL(mediaPath, MEDIA_ORIGIN);

        response.writeHead(302, {
          Location: mediaUrl.toString(),
        });
        response.end();
        return;
      }

      next();
    });
  }

  eleventyConfig.setServerOptions({ middleware });

  eleventyConfig.addPlugin(pluginRss);
  eleventyConfig.addPlugin(cssPlugin, { inputDir: INPUT_DIR });
  eleventyConfig.addPlugin(collectionsPlugin);
  eleventyConfig.addPlugin(contentRecordsPlugin);
  eleventyConfig.addPlugin(filtersPlugin, {
    extraFilters: {
      nbsp: nbspFilter(NBSP_MIN_WORDS, NBSP_MAX_LENGTH),
    },
  });
  eleventyConfig.addPlugin(shortcodesPlugin, { inputDir: INPUT_DIR });
  eleventyConfig.addPlugin(markdownPlugin);
  eleventyConfig.addPlugin(staticAssetsPlugin);
  eleventyConfig.addPlugin(urlsPlugin);
  eleventyConfig.addPlugin(directoriesPlugin);

  eleventyConfig.addGlobalData("generated", () => {
    return new Date();
  });

  // Expose dates that are intentional content metadata, not filesystem defaults.
  eleventyConfig.addGlobalData("eleventyComputed.contentDate", () => {
    return (data) => {
      const hasFrontMatterDate = Boolean(data.date);
      const hasDateInFilename = DATED_CONTENT_PATH.test(data.page.inputPath);

      if (!hasFrontMatterDate && !hasDateInFilename) {
        return null;
      }

      return data.page.date;
    };
  });

  return {
    dir: {
      input: INPUT_DIR,
      output: "_site",
      includes: "/_includes",
      layouts: "/_layouts",
    },
    templateFormats: ["html", "njk", "md", "gmi", "typ", "11ty.js"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
    passthroughFileCopy: true,
  };
}
