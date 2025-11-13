export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
};

export async function toolSearchWeb(query: string): Promise<SearchResult[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error("Search failed");
  return (await res.json()) as SearchResult[];
}

export async function toolFetchUrl(url: string): Promise<{ title: string; text: string }>{
  const res = await fetch(`/api/fetch?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error("Fetch failed");
  return (await res.json()) as { title: string; text: string };
}

export async function toolWeather(location: string): Promise<{ location: string; summary: string }>{
  const res = await fetch(`/api/weather?location=${encodeURIComponent(location)}`);
  if (!res.ok) throw new Error("Weather failed");
  return (await res.json()) as { location: string; summary: string };
}

export function summarizeText(text: string, maxSentences = 5): string {
  const clean = text
    .replace(/\s+/g, " ")
    .replace(/\[[^\]]*\]/g, "")
    .trim();
  const sentences = clean.split(/(?<=[\.!?])\s+/);
  if (sentences.length <= maxSentences) return clean;

  const freq = new Map<string, number>();
  const tokenize = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const stop = new Set(["the","a","an","and","or","but","if","then","else","when","at","by","for","in","of","on","to","up","with","is","am","are","was","were","be","been"]);
  for (const s of sentences) {
    for (const t of tokenize(s)) {
      if (stop.has(t) || t.length < 3) continue;
      freq.set(t, (freq.get(t) || 0) + 1);
    }
  }
  const scoreSentence = (s: string) => tokenize(s).reduce((acc, t) => acc + (freq.get(t) || 0), 0);
  const ranked = sentences
    .map((s, i) => ({ s, i, score: scoreSentence(s) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s.trim());
  return ranked.join(" ");
}
