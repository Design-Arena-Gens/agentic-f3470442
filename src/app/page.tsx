"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  autoLearnFromUtterance,
  loadMemory,
  remember,
  searchMemory,
  type MemoryFact,
} from "@/lib/memory";
import { summarizeText, toolFetchUrl, toolSearchWeb, toolWeather } from "@/lib/tools";

type Message = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
};

function useSpeech() {
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    synthRef.current = window.speechSynthesis || null;
    const updateVoices = () => setVoices(synthRef.current?.getVoices() || []);
    updateVoices();
    if (synthRef.current) {
      synthRef.current.onvoiceschanged = updateVoices;
    }
  }, []);

  const speak = (text: string, voiceName?: string) => {
    const synth = synthRef.current;
    if (!synth) return;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voice = voices.find((v) => (voiceName ? v.name === voiceName : v.lang.startsWith("en")));
    if (voice) utter.voice = voice;
    utter.rate = 1.02;
    utter.pitch = 1.0;
    synth.speak(utter);
  };

  return { speak, voices };
}

function useSpeechRecognition(onText: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const recogRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const recog = new SR();
    recog.lang = "en-US";
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recogRef.current = recog;

    const onResult = (ev: any) => {
      const t = ev.results?.[0]?.[0]?.transcript || "";
      if (t) onText(t);
    };
    const onEnd = () => setIsListening(false);
    recog.addEventListener("result", onResult);
    recog.addEventListener("end", onEnd);
    return () => {
      recog.removeEventListener("result", onResult);
      recog.removeEventListener("end", onEnd);
      try { recog.stop(); } catch {}
    };
  }, [onText]);

  const start = () => {
    if (!recogRef.current) return;
    try {
      setIsListening(true);
      recogRef.current.start();
    } catch {}
  };
  const stop = () => {
    if (!recogRef.current) return;
    try { recogRef.current.stop(); } catch {}
  };
  return { isListening, start, stop };
}

function extractUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s]+/i);
  return m ? m[0] : null;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [autoLearn, setAutoLearn] = useState(true);
  const [memory, setMemory] = useState<MemoryFact[]>([]);
  const [busy, setBusy] = useState(false);
  const { speak } = useSpeech();
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMemory(loadMemory());
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const addMessage = (role: Message["role"], text: string) => {
    const msg: Message = { id: `${Date.now()}_${Math.random()}`, role, text };
    setMessages((prev) => [...prev, msg]);
    return msg;
  };

  const respond = async (text: string) => {
    addMessage("assistant", text);
    speak(text);
  };

  const considerMemory = (query: string): string[] => {
    const hits = searchMemory(query, 3);
    if (!hits.length) return [];
    return hits.map((h) => `Memory: ${h.text}`);
  };

  const runAgent = async (userText: string) => {
    setBusy(true);
    try {
      const contextLines = considerMemory(userText);
      const lower = userText.toLowerCase();

      if (autoLearn) {
        const learned = autoLearnFromUtterance(userText);
        if (learned.length) setMemory(loadMemory());
      }

      // Time/date
      if (/(time|date)\b/.test(lower)) {
        const now = new Date();
        const t = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const d = now.toLocaleDateString();
        const extra = contextLines.join(" \n");
        await respond(`It is ${t} on ${d}. ${extra}`.trim());
        return;
      }

      // Weather
      if (/\b(weather|temperature|forecast)\b/.test(lower)) {
        const locMatch = userText.match(/in\s+([A-Za-z\s]+)$/i) || userText.match(/for\s+([A-Za-z\s]+)$/i);
        const loc = locMatch ? locMatch[1].trim() : "your location";
        const w = await toolWeather(loc);
        const extra = contextLines.join(" \n");
        await respond(`${w.summary}${extra ? "\n" + extra : ""}`);
        return;
      }

      // Web search
      if (/(search|look up|find)\b/.test(lower)) {
        const q = userText.replace(/^(please\s+)?(search|look up|find)\b/i, "").trim() || userText;
        const results = await toolSearchWeb(q);
        if (!results.length) {
          await respond("I couldn't find anything useful.");
          return;
        }
        const top = results.slice(0, 3).map((r, i) => `${i + 1}. ${r.title} ? ${r.url}`);
        const extra = contextLines.join(" \n");
        await respond(`Here is what I found:\n${top.join("\n")}\n${extra}`.trim());
        return;
      }

      // Summarize URL
      if (/(open|summarize|read)\b/.test(lower) && extractUrl(userText)) {
        const url = extractUrl(userText)!;
        const page = await toolFetchUrl(url);
        const summary = summarizeText(page.text, 5);
        const extra = contextLines.join(" \n");
        await respond(`Summary of ${page.title}: ${summary}${extra ? "\n" + extra : ""}`);
        return;
      }

      // Fallback: acknowledge and recall related memory
      const extra = contextLines.join(" \n");
      await respond(`Noted. ${extra}`.trim());
    } catch (e: any) {
      await respond("I ran into an issue handling that request.");
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async () => {
    const text = input.trim();
    if (!text) return;
    setInput("");
    addMessage("user", text);
    await runAgent(text);
  };

  const { isListening, start, stop } = useSpeechRecognition((t) => {
    addMessage("user", t);
    runAgent(t);
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-50 to-white dark:from-black dark:to-zinc-900">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">J.A.R.V.I.S</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Just A Rather Very Intelligent System ? voice assistant with auto-learning.</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" className="size-4" checked={autoLearn} onChange={(e) => setAutoLearn(e.target.checked)} />
              AutoLearn
            </label>
            <button
              onClick={() => (isListening ? stop() : start())}
              className={`rounded-full px-4 py-2 text-sm font-medium text-white ${isListening ? "bg-red-600" : "bg-blue-600"}`}
            >
              {isListening ? "Stop Listening" : "Start Listening"}
            </button>
          </div>
        </header>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          <section className="md:col-span-2 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
            <div ref={listRef} className="h-[56vh] overflow-y-auto pr-2">
              {messages.length === 0 && (
                <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
                  Try: "What's the weather in Paris?", "Search quantum computing", "Summarize https://en.wikipedia.org/wiki/Next.js", or "My name is Alex".
                </div>
              )}
              <div className="space-y-3">
                {messages.map((m) => (
                  <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className={`${m.role === "user" ? "bg-blue-600 text-white" : "bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"} rounded-2xl px-4 py-2 max-w-[80%] whitespace-pre-wrap`}>
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <input
                className="flex-1 rounded-full border border-zinc-300 bg-white px-4 py-3 text-zinc-900 shadow-sm outline-none placeholder-zinc-400 focus:border-blue-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                placeholder="Say or type a request..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    onSubmit();
                  }
                }}
                disabled={busy}
              />
              <button
                onClick={onSubmit}
                disabled={busy}
                className="rounded-full bg-zinc-900 px-5 py-3 text-white disabled:opacity-50 dark:bg-zinc-200 dark:text-zinc-900"
              >
                Send
              </button>
            </div>
            {busy && <div className="mt-2 text-xs text-zinc-500">Thinking...</div>}
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <button onClick={() => { const t = "What time is it?"; addMessage("user", t); runAgent(t); }} className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700">Time</button>
              <button onClick={() => { const t = "What's the weather in New York?"; addMessage("user", t); runAgent(t); }} className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700">Weather</button>
              <button onClick={() => { const t = "Search Next.js app router"; addMessage("user", t); runAgent(t); }} className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700">Search</button>
              <button onClick={() => { const t = "Summarize https://en.wikipedia.org/wiki/Next.js"; addMessage("user", t); runAgent(t); }} className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700">Summarize URL</button>
            </div>
          </section>

          <aside className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">Memory</h2>
            <div className="h-[56vh] overflow-y-auto">
              {memory.length === 0 ? (
                <div className="text-sm text-zinc-500">No memories yet. Speak to teach me.</div>
              ) : (
                <ul className="space-y-2">
                  {memory.map((m) => (
                    <li key={m.id} className="rounded-lg border border-zinc-200 p-2 text-sm dark:border-zinc-800">
                      <div className="text-zinc-800 dark:text-zinc-100">{m.text}</div>
                      <div className="mt-1 text-[10px] text-zinc-500">{new Date(m.createdAt).toLocaleString()}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => {
                  const t = prompt("Add a memory:") || "";
                  if (!t.trim()) return;
                  remember(t.trim(), ["manual"]);
                  setMemory(loadMemory());
                }}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
              >
                Add Memory
              </button>
              <button
                onClick={() => setMemory(loadMemory())}
                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
                title="Refresh"
              >?</button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
