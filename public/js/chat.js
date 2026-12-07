// Interface do assistente: envia a pergunta ao servidor e mostra a resposta em streaming.
(function () {
  const fab = document.getElementById("chat-fab");
  const panel = document.getElementById("chat-panel");
  const closeBtn = document.getElementById("chat-close");
  const list = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const sendBtn = document.getElementById("chat-send");

  const history = []; // { role: "user" | "assistant", content: string }
  let busy = false;

  const SUGGESTIONS = [
    "Quais são as etapas do LOTO?",
    "Como calcular o OEE?",
    "Diferença entre manutenção preventiva e preditiva",
    "O que é um gêmeo digital?",
  ];

  // ---------- abrir / fechar ----------
  function openChat() {
    panel.hidden = false;
    fab.hidden = true;
    input.focus();
  }
  function closeChat() {
    panel.hidden = true;
    fab.hidden = false;
    fab.focus();
  }
  fab.addEventListener("click", openChat);
  closeBtn.addEventListener("click", closeChat);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) closeChat();
  });
  document.querySelectorAll("[data-open-chat]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.preventDefault();
      openChat();
    })
  );

  // ---------- Markdown mínimo e seguro (escapa HTML antes de formatar) ----------
  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }
  function inline(s) {
    return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
  }
  function renderMarkdown(text) {
    const lines = escapeHtml(text).split("\n");
    let html = "";
    let listType = null;
    let para = [];
    const flushPara = () => {
      if (para.length) html += `<p>${inline(para.join("<br>"))}</p>`;
      para = [];
    };
    const closeList = () => {
      if (listType) html += `</${listType}>`;
      listType = null;
    };
    for (const raw of lines) {
      const line = raw.trim();
      const ul = line.match(/^[-*•]\s+(.*)/);
      const ol = line.match(/^\d+[.)]\s+(.*)/);
      if (ul || ol) {
        flushPara();
        const type = ul ? "ul" : "ol";
        if (listType !== type) {
          closeList();
          html += `<${type}>`;
          listType = type;
        }
        html += `<li>${inline((ul || ol)[1])}</li>`;
      } else if (!line) {
        flushPara();
        closeList();
      } else {
        closeList();
        para.push(line.replace(/^#{1,6}\s+/, ""));
      }
    }
    flushPara();
    closeList();
    return html;
  }

  // ---------- mensagens ----------
  function addMessage(role, text) {
    const el = document.createElement("div");
    el.className = `chat-msg ${role}`;
    if (role === "bot") el.innerHTML = renderMarkdown(text);
    else el.textContent = text;
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
    return el;
  }

  function showSuggestions() {
    const box = document.createElement("div");
    box.className = "chat-suggestions";
    for (const s of SUGGESTIONS) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = s;
      b.addEventListener("click", () => {
        box.remove();
        ask(s);
      });
      box.appendChild(b);
    }
    list.appendChild(box);
  }

  addMessage(
    "bot",
    "Olá! Sou o assistente do **Projeto Braço Robótico**. Respondo dúvidas sobre segurança do trabalho, processos de manufatura, Lean, qualidade, manutenção e Indústria 4.0, com base na pesquisa da turma."
  );
  showSuggestions();

  // ---------- envio ----------
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text) ask(text);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  });

  function setBusy(v) {
    busy = v;
    sendBtn.disabled = v;
    input.disabled = v;
  }

  async function ask(question) {
    if (busy) return;
    list.querySelector(".chat-suggestions")?.remove();
    addMessage("user", question);
    input.value = "";
    input.style.height = "auto";
    setBusy(true);

    const botEl = addMessage("bot", "");
    botEl.classList.add("chat-typing");
    let answer = "";
    let sources = [];
    let failed = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Erro ${res.status}`);
      }

      // Lê o fluxo SSE: blocos separados por linha em branco, com "event:" e "data:"
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const event = (block.match(/^event: (.*)$/m) || [])[1];
          const dataLine = (block.match(/^data: (.*)$/m) || [])[1];
          if (!event || !dataLine) continue;
          const data = JSON.parse(dataLine);
          if (event === "sources") sources = data;
          else if (event === "delta") {
            answer += data.text;
            botEl.innerHTML = renderMarkdown(answer);
            list.scrollTop = list.scrollHeight;
          } else if (event === "error") {
            throw new Error(data.error);
          }
        }
      }
    } catch (err) {
      failed = true;
      botEl.remove();
      addMessage("error", err.message || "Falha de conexão com o servidor.");
    } finally {
      botEl.classList.remove("chat-typing");
      setBusy(false);
      input.focus();
    }

    if (!failed && answer) {
      if (sources.length) {
        const src = document.createElement("div");
        src.className = "chat-sources";
        src.textContent = "Trechos consultados: " + sources.map((s) => s.title).join(" · ");
        botEl.appendChild(src);
      }
      history.push({ role: "user", content: question }, { role: "assistant", content: answer });
    }
  }
})();
