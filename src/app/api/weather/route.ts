import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const location = searchParams.get("location") || "";
  if (!location) {
    return new Response(JSON.stringify({ location: "", summary: "Please provide a location." }), { status: 200, headers: { "content-type": "application/json" } });
  }
  try {
    const res = await fetch(`https://wttr.in/${encodeURIComponent(location)}?format=j1`, { cache: "no-store" });
    const data = await res.json();
    const current = data?.current_condition?.[0];
    const desc = current?.weatherDesc?.[0]?.value || "";
    const tempC = current?.temp_C;
    const feelsC = current?.FeelsLikeC;
    const summary = `Weather in ${location}: ${desc}, ${tempC}?C (feels ${feelsC}?C).`;
    return new Response(JSON.stringify({ location, summary }), { status: 200, headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ location, summary: "Unable to fetch weather right now." }), { status: 200, headers: { "content-type": "application/json" } });
  }
}
