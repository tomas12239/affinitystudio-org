export type XTweet = {
  id: string;
  url: string;
  author: string;
  handle: string;
  text: string;
  photos: string[];
};

// Helper to map raw minimal config into XTweet
export function buildXTweets(config: Array<Partial<XTweet> & { url: string }>): XTweet[] {
  return config.map((c, i) => ({
    id: c.id || `${i}`,
    author: c.author || "",
    handle: c.handle || "",
    text: c.text || "",
    photos: c.photos || [],
    url: c.url,
  }));
}


