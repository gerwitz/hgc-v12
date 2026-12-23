import { markdownPath } from "../bonbon.js";

const SERIES_TAGS = [
  "writing",
  "notes",
  "weeknotes",
  "bearsDevlog",
  "hexmapDevlog",
];

const compareSeriesEntries = (tag) =>
{
  if (tag === "weeknotes")
  {
    return (first, second) => Number(first.fileSlug) - Number(second.fileSlug);
  }

  return (first, second) => first.date - second.date
    || String(first.url).localeCompare(String(second.url));
};

// Share collection items without touching lazy templateContent/content getters.
export const markdownPages = (collection) =>
{
  const eligible = collection.getAll().filter((item) =>
  {
    return typeof item.inputPath === "string"
      && item.inputPath.endsWith(".md")
      && typeof item.url === "string"
      && item.url.length > 0
      && item.data?.markdown === true
      && item.data?.draft !== true;
  });

  const neighborsByUrl = new Map();

  for (const tag of SERIES_TAGS)
  {
    const series = eligible
      .filter((item) => Array.isArray(item.data?.tags) && item.data.tags.includes(tag) && !item.url.endsWith("/devlog/"))
      .slice()
      .sort(compareSeriesEntries(tag));

    for (let index = 0; index < series.length; index += 1)
    {
      const previous = series[index - 1];
      const next = series[index + 1];

      neighborsByUrl.set(series[index].url, {
        urlPrev: previous ? markdownPath(previous.url) : undefined,
        urlNext: next ? markdownPath(next.url) : undefined,
      });
    }
  }

  return eligible.map((entry) =>
  {
    const neighbors = neighborsByUrl.get(entry.url) || {};

    return {
      data: entry.data,
      date: entry.date,
      fileSlug: entry.fileSlug,
      inputPath: entry.inputPath,
      page: entry.page,
      url: entry.url,
      urlPrev: neighbors.urlPrev,
      urlNext: neighbors.urlNext,
    };
  });
};
