import { buildTocOpml } from "../../../eleventy/bonbon.js";

export default class BonbonToc
{
  data()
  {
    return {
      eleventyExcludeFromCollections: true,
      layout: false,
      permalink: "/.well-known/toc.opml",
    };
  }

  render(data)
  {
    return buildTocOpml(data.collections, data.generated);
  }
}
