// Recuperação (o "R" do RAG): divide a base de conhecimento em blocos
// e escolhe os mais relevantes para cada pergunta usando BM25.
// Não usa embeddings nem serviços externos: tudo roda localmente.
import fs from "node:fs";

const STOPWORDS = new Set(
  (
    "a o e é de do da dos das em no na nos nas um uma uns umas para por pelo pela " +
    "com sem que se ao aos à às ou como mais menos muito sua seu suas seus isso este " +
    "esta esse essa qual quais quando onde porque porquê sobre entre também já não sim " +
    "me te lhe nos vos eu tu ele ela eles elas você vocês ser são foi está estão ter tem " +
    "há pode podem fazer faz the of and"
  ).split(/\s+/)
);

// minúsculas, sem acentos, só letras/números
function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ");
}

// radical bem simples: remove plurais e algumas terminações comuns
function stem(word) {
  if (word.length <= 3) return word;
  return word
    .replace(/(coes|soes)$/, "cao")
    .replace(/(oes|aes)$/, "ao")
    .replace(/(is)$/, "l")
    .replace(/s$/, "");
}

export function tokenize(text) {
  return normalize(text)
    .split(/[\s-]+/)
    .filter((t) => t && !STOPWORDS.has(t))
    .map(stem);
}

// Lê o Markdown: "# " = seção, "## " = bloco (chunk)
export function loadChunks(filePath) {
  const md = fs.readFileSync(filePath, "utf8");
  const chunks = [];
  let section = "";
  let current = null;

  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith("# ")) {
      section = line.slice(2).trim();
    } else if (line.startsWith("## ")) {
      if (current) chunks.push(current);
      current = { id: chunks.length + 1, section, title: line.slice(3).trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) chunks.push(current);

  return chunks.map((c) => {
    const text = c.lines.join("\n").trim();
    const keywords = (text.match(/^Palavras-chave:\s*(.*)$/m) || [])[1] || "";
    const source = (text.match(/^Fonte:\s*(.*)$/m) || [])[1] || "";
    // título e palavras-chave entram 3x para pesar mais na busca
    const indexText = `${c.title} ${c.title} ${c.title} ${keywords} ${keywords} ${text}`;
    return { id: c.id, section: c.section, title: c.title, source, text, tokens: tokenize(indexText) };
  });
}

export class Retriever {
  constructor(chunks, { k1 = 1.5, b = 0.75 } = {}) {
    this.chunks = chunks;
    this.k1 = k1;
    this.b = b;
    this.avgLen = chunks.reduce((s, c) => s + c.tokens.length, 0) / chunks.length;
    this.tf = chunks.map((c) => {
      const m = new Map();
      for (const t of c.tokens) m.set(t, (m.get(t) || 0) + 1);
      return m;
    });
    const df = new Map();
    for (const m of this.tf) for (const t of m.keys()) df.set(t, (df.get(t) || 0) + 1);
    const n = chunks.length;
    this.idf = new Map([...df].map(([t, d]) => [t, Math.log(1 + (n - d + 0.5) / (d + 0.5))]));
  }

  search(query, topK = 6) {
    const qTokens = [...new Set(tokenize(query))];
    if (qTokens.length === 0) return [];

    const scored = this.chunks.map((chunk, i) => {
      const tf = this.tf[i];
      const len = chunk.tokens.length;
      let score = 0;
      for (const t of qTokens) {
        const f = tf.get(t);
        if (!f) continue;
        const idf = this.idf.get(t) || 0;
        score += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * len) / this.avgLen));
      }
      return { chunk, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}
