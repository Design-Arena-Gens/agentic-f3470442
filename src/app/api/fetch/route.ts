import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const url = searchParams.get("url");
  if (!url) return new Response("Missing url", { status: 400 });
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, cache: "no-store" });
    const html = await res.text();
    const titleMatch = html.match(/<title>(.*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1] : url;
    const text = stripTags(html);
    return new Response(JSON.stringify({ title, text }), { status: 200, headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ title: url, text: "" }), { status: 200, headers: { "content-type": "application/json" } });
  }
}
