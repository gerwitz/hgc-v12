import { SITE_ORIGIN } from "../../../eleventy/bonbon.js";

export default class BonbonMetadata
{
  data()
  {
    return {
      eleventyExcludeFromCollections: true,
      layout: false,
      permalink: "/.well-known/bonbon.json",
    };
  }

  render()
  {
    return `${JSON.stringify({
      urlMirrorOf: `${SITE_ORIGIN}/`,
    }, null, 2)}\n`;
  }
}
