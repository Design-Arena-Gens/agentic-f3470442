import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");
  if (!q || q.trim().length < 2) {
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  }
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_redirect=1&no_html=1`;
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, cache: "no-store" });
    const data = await res.json();
    const results: Array<{ title: string; url: string; snippet: string }> = [];
    if (data.AbstractURL && data.AbstractText) {
      results.push({ title: data.Heading || q, url: data.AbstractURL, snippet: data.AbstractText });
    }
    if (Array.isArray(data.RelatedTopics)) {
      for (const rt of data.RelatedTopics) {
        if (rt.Text && rt.FirstURL) {
          results.push({ title: rt.Text.split(" - ")[0], url: rt.FirstURL, snippet: rt.Text });
        } else if (Array.isArray(rt.Topics)) {
          for (const t of rt.Topics) {
            if (t.Text && t.FirstURL) {
              results.push({ title: t.Text.split(" - ")[0], url: t.FirstURL, snippet: t.Text });
            }
          }
        }
      }
    }
    return new Response(JSON.stringify(results.slice(0, 8)), { status: 200, headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  }
}
