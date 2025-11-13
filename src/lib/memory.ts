export type MemoryFact = {
  id: string;
  text: string;
  createdAt: number;
  tags: string[];
};

const STORAGE_KEY = "jarvis_memory_v1";

function getWindow(): Window | null {
  if (typeof window === "undefined") return null;
  return window;
}

export function loadMemory(): MemoryFact[] {
  const win = getWindow();
  if (!win) return [];
  const raw = win.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as MemoryFact[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMemory(facts: MemoryFact[]): void {
  const win = getWindow();
  if (!win) return;
  win.localStorage.setItem(STORAGE_KEY, JSON.stringify(facts));
}

export function remember(text: string, tags: string[] = []): MemoryFact {
  const facts = loadMemory();
  const fact: MemoryFact = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    text: text.trim(),
    createdAt: Date.now(),
    tags,
  };
  facts.unshift(fact);
  saveMemory(facts);
  return fact;
}

export function forget(id: string): void {
  const facts = loadMemory().filter((f) => f.id !== id);
  saveMemory(facts);
}

const STOPWORDS = new Set([
  "a","an","the","and","or","but","if","then","else","when","at","by","for","in","of","on","to","up","with","is","am","are","was","were","be","been","it","that","this","these","those","as","from","so","do","does","did","doing","have","has","had","having","i","you","he","she","we","they","my","your","our","their"
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export function searchMemory(query: string, limit = 5): MemoryFact[] {
  const qTokens = tokenize(query);
  const facts = loadMemory();
  const scored = facts
    .map((f) => {
      const fTokens = tokenize(f.text);
      const overlap = fTokens.filter((t) => qTokens.includes(t)).length;
      const score = overlap / Math.sqrt((fTokens.length || 1) * (qTokens.length || 1));
      return { fact: f, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.fact);
  return scored;
}

export function autoLearnFromUtterance(utterance: string): MemoryFact[] {
  const learned: MemoryFact[] = [];
  const text = utterance.trim();
  // Simple patterns
  const patterns: Array<{ regex: RegExp; make: (m: RegExpMatchArray) => string | null }>= [
    {
      regex: /(my name is|i am|i'm)\s+([a-zA-Z][a-zA-Z\-']+)/i,
      make: (m) => `User name is ${m[2]}`,
    },
    {
      regex: /(my favorite|i like|i love)\s+([^\.\!\?]+)/i,
      make: (m) => `User preference: ${m[2]}`,
    },
    {
      regex: /([A-Za-z0-9\s]+?)\s+is\s+([A-Za-z0-9\s]+?)(?:\.|!|\?|$)/,
      make: (m) => {
        const subject = m[1].trim();
        const predicate = m[2].trim();
        if (subject.toLowerCase().startsWith("what") || subject.length < 2) return null;
        return `${subject} is ${predicate}`;
      },
    },
  ];

  for (const p of patterns) {
    const m = text.match(p.regex);
    if (m) {
      const factText = p.make(m);
      if (factText && factText.length > 5) {
        learned.push(remember(factText, ["autolearn"]))
      }
    }
  }
  return learned;
}
