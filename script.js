// ---------------------------------------------------------------
// EDU 4 U — Frontend Logic (Friendly AI + Image Paste + Search)
// ---------------------------------------------------------------

const GROQ_API_KEY = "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";

const SESSION_ID = (() => {
  let id = localStorage.getItem("edu4u_session_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("edu4u_session_id", id);
  }
  return id;
})();

const el = (id) => document.getElementById(id);

const appLayout = el("appLayout");
const messagesEl = el("messages");
const composer = el("composer");
const messageInput = el("messageInput");
const sendBtn = el("sendBtn");
const micBtn = el("micBtn");
const composerStatus = el("composerStatus");
const dropzone = el("dropzone");
const fileInput = el("fileInput");
const composerFileInput = el("composerFileInput");
const fileListEl = el("fileList");
const searchToggle = el("searchToggle");
const resetBtn = el("resetBtn");
const sidebar = el("sidebar");
const sidebarToggle = el("sidebarToggle");
const minimizeBtn = el("minimizeBtn");

let uploadedFiles = [];
let researchMode = true; // Default Google/Web Search ON

// --- Helpers ---------------------------------------------------------------
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function formatReply(text) {
  let safe = escapeHtml(text);
  safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  safe = safe.replace(/\n{2,}/g, "</p><p>");
  safe = safe.replace(/\n/g, "<br>");
  return `<p>${safe}</p>`;
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addMessage(role, html, { thinking = false } = {}) {
  const wrap = document.createElement("div");
  wrap.className = `msg msg-${role}` + (thinking ? " thinking" : "");
  
  const avatarHtml = role === "user"
    ? "U"
    : `<svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3zM5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z"/></svg>`;

  wrap.innerHTML = `
    <div class="avatar">${avatarHtml}</div>
    <div class="bubble">${html}</div>
  `;
  messagesEl.appendChild(wrap);
  scrollToBottom();
  return wrap;
}

// ---------------------------------------------------------------
// Live Web/Google Search Function
// ---------------------------------------------------------------
async function fetchLiveSearch(query) {
  try {
    const res = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&origin=*`);
    const data = await res.json();
    let searchResults = [];

    if (data.AbstractText) {
      searchResults.push(data.AbstractText);
    }
    
    if (data.RelatedTopics && Array.isArray(data.RelatedTopics)) {
      data.RelatedTopics.forEach((topic) => {
        if (topic.Text && searchResults.length < 5) {
          searchResults.push(topic.Text);
        }
      });
    }

    return searchResults.join("\n\n");
  } catch (err) {
    return "";
  }
}

// ---------------------------------------------------------------
// API FETCH (Groq Cloud AI + Friendly & Smart Instructions)
// ---------------------------------------------------------------
async function apiFetch(path, options = {}) {
  if (path === "/api/files") {
    return [...uploadedFiles];
  } 
  else if (path === "/api/upload") {
    const file = options.body.get("file");
    if (!file) throw new Error("No file found!");
    return {
      id: crypto.randomUUID(),
      name: file.name,
      size_kb: Math.round(file.size / 1024) || 1
    };
  } 
  else if (path.startsWith("/api/files/")) {
    return { success: true };
  } 
  else if (path === "/api/session") {
    return { success: true };
  } 
  else if (path === "/api/chat") {
    const body = JSON.parse(options.body);
    const userMsg = body.message;
    
    try {
      let liveContext = "";
      
      // Search Web/Google if Research Mode is enabled
      if (body.use_search) {
        liveContext = await fetchLiveSearch(userMsg);
      }

      // Friendly and accurate system instructions
      let finalSystemPrompt = `You are EDU 4 U, a warm, friendly, encouraging, and smart AI study companion. 
      Guidelines for your answers:
      1. Be warm, supportive, and conversational in English.
      2. Break down complex topics into simple, step-by-step explanations.
      3. Double-check your reasoning to ensure high accuracy.
      4. Use formatting like bullet points and bold text to make answers easy to read.`;

      let userPrompt = userMsg;

      if (liveContext) {
        userPrompt = `[Web Search Information]:\n${liveContext}\n\n[Student Question]: ${userMsg}\nCarefully analyze the context above and provide a clear, accurate, and friendly step-by-step answer in English.`;
      }

      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: finalSystemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error?.message || `API Error: ${response.status}`);
      }

      const data = await response.json();
      const replyText = data.choices?.[0]?.message?.content || "Sorry, I couldn't process that. Could you try asking again?";
      
      return {
        reply: replyText,
        used_search: body.use_search && liveContext.length > 0
      };
    } catch (error) {
      throw new Error("EDU 4 U AI Error: " + error.message);
    }
  } 
  else {
    throw new Error("API Not Found");
  }
}

// --- File upload -------------------------------------------------------------
function renderFileList() {
  fileListEl.innerHTML = "";
  if (uploadedFiles.length === 0) {
    fileListEl.innerHTML = `<li class="file-list-empty">No files uploaded yet.</li>`;
    return;
  }
  for (const f of uploadedFiles) {
    const li = document.createElement("li");
    li.className = "file-chip";
    li.innerHTML = `
      <svg class="fc-icon" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.5"/></svg>
      <div class="fc-info">
        <div class="fc-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
        <div class="fc-size">${f.size_kb} KB</div>
      </div>
      <button class="fc-remove" data-id="${f.id}" aria-label="Remove file">×</button>
    `;
    fileListEl.appendChild(li);
  }
}
renderFileList();

async function uploadFile(file) {
  const formData = new FormData();
  formData.append("file", file);
  composerStatus.textContent = `Uploading: ${file.name}...`;
  composerStatus.classList.remove("error");
  try {
    const info = await apiFetch("/api/upload", { method: "POST", body: formData });
    uploadedFiles.push(info);
    renderFileList();
    composerStatus.textContent = `✓ ${file.name} uploaded successfully!`;
  } catch (e) {
    composerStatus.textContent = e.message;
    composerStatus.classList.add("error");
  }
}

fileListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest(".fc-remove");
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    await apiFetch(`/api/files/${id}`, { method: "DELETE" });
    uploadedFiles = uploadedFiles.filter((f) => f.id !== id);
    renderFileList();
  } catch (e) {
    composerStatus.textContent = e.message;
    composerStatus.classList.add("error");
  }
});

// --- Clipboard Image Paste Support (Ctrl + V) ---
document.addEventListener("paste", (e) => {
  const items = (e.clipboardData || e.originalEvent.clipboardData)?.items;
  if (!items) return;

  for (const item of items) {
    if (item.type.indexOf("image") === 0) {
      const blob = item.getAsFile();
      if (blob) {
        const file = new File([blob], `pasted-image-${Date.now()}.png`, { type: blob.type });
        uploadFile(file);
      }
    }
  }
});

// Sidebar & Keyboard area file inputs
fileInput.addEventListener("change", () => {
  if (fileInput.files.length) uploadFile(fileInput.files[0]);
  fileInput.value = "";
});

if (composerFileInput) {
  composerFileInput.addEventListener("change", () => {
    if (composerFileInput.files.length) uploadFile(composerFileInput.files[0]);
    composerFileInput.value = "";
  });
}

// --- Sidebar Collapse/Expand Toggle ---------------------------------------
minimizeBtn.addEventListener("click", () => {
  appLayout.classList.add("sidebar-collapsed");
});

sidebarToggle.addEventListener("click", () => {
  if (appLayout.classList.contains("sidebar-collapsed")) {
    appLayout.classList.remove("sidebar-collapsed");
  } else {
    appLayout.classList.toggle("sidebar-open");
  }
});

// --- Research mode toggle ---------------------------------------
searchToggle.addEventListener("click", () => {
  researchMode = !researchMode;
  searchToggle.setAttribute("aria-checked", String(researchMode));
});

// --- Reset session -------------------------------------------------------
resetBtn.addEventListener("click", async () => {
  if (!confirm("Are you sure you want to clear all files and chat history to start fresh?")) return;
  try {
    await apiFetch("/api/session", { method: "DELETE" });
  } catch (_) {}
  uploadedFiles = [];
  renderFileList();
  messagesEl.innerHTML = "";
  addMessage(
    "ai",
    formatReply("Hello! Chat history cleared. How can I assist you with your studies today?")
  );
});

// --- Chat submit -------------------------------------------------------------
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
});

messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    composer.requestSubmit();
  }
});

composer.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;

  addMessage("user", formatReply(text));
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendBtn.disabled = true;
  composerStatus.textContent = "";
  composerStatus.classList.remove("error");

  const thinkingBubble = addMessage("ai", "Thinking...", { thinking: true });

  try {
    const data = await apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, use_search: researchMode }),
    });

    thinkingBubble.classList.remove("thinking");
    const searchTag = data.used_search
      ? `<span class="file-tag">🔎 Google Search</span>`
      : "";
    thinkingBubble.querySelector(".bubble").innerHTML =
      searchTag + formatReply(data.reply);
  } catch (err) {
    thinkingBubble.classList.remove("thinking");
    thinkingBubble.querySelector(".bubble").classList.add("error");
    thinkingBubble.querySelector(".bubble").innerHTML = `<p>⚠ Error: ${escapeHtml(
      err.message
    )}</p>`;
  } finally {
    sendBtn.disabled = false;
    scrollToBottom();
  }
});

// --- Voice input (Web Speech API) --------
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (!SpeechRecognition) {
  micBtn.disabled = true;
  micBtn.title = "Voice input is not supported in this browser";
} else {
  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;

  let listening = false;

  recognition.onstart = () => {
    listening = true;
    micBtn.classList.add("listening");
    composerStatus.textContent = "Listening... Speak now.";
  };

  recognition.onresult = (event) => {
    let transcript = "";
    for (const result of event.results) transcript += result[0].transcript;
    messageInput.value = transcript;
    messageInput.dispatchEvent(new Event("input"));
  };

  recognition.onerror = (event) => {
    composerStatus.textContent = `Voice input error: ${event.error}`;
    composerStatus.classList.add("error");
  };

  recognition.onend = () => {
    listening = false;
    micBtn.classList.remove("listening");
    if (composerStatus.textContent === "Listening... Speak now.") composerStatus.textContent = "";
  };

  micBtn.addEventListener("click", () => {
    if (listening) {
      recognition.stop();
      return;
    }
    recognition.lang = "en-US";
    recognition.start();
  });
}
  
