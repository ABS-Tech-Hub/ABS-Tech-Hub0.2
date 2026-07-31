// ---------------------------------------------------------------
// Shikkha AI — frontend logic
// No build step, no framework — plain JS so it's easy to read,
// fork, and extend on GitHub.
// ---------------------------------------------------------------

const API_BASE = ""; // same-origin (FastAPI serves this file too)

// --- Session id: persists in this browser so uploaded files / chat
// history survive a page refresh, but two visitors never see each
// other's data.
const SESSION_ID = (() => {
  let id = localStorage.getItem("shikkha_session_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("shikkha_session_id", id);
  }
  return id;
})();

const el = (id) => document.getElementById(id);

const messagesEl = el("messages");
const composer = el("composer");
const messageInput = el("messageInput");
const sendBtn = el("sendBtn");
const micBtn = el("micBtn");
const voiceLang = el("voiceLang");
const composerStatus = el("composerStatus");
const dropzone = el("dropzone");
const fileInput = el("fileInput");
const fileListEl = el("fileList");
const searchToggle = el("searchToggle");
const resetBtn = el("resetBtn");
const sidebar = el("sidebar");
const sidebarToggle = el("sidebarToggle");

let uploadedFiles = [];
let researchMode = false;

// --- Helpers ---------------------------------------------------------------
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Very small formatter: escapes HTML first (safety), then re-enables
// **bold**, line breaks, and bullet lines so answers look tidy.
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
  wrap.innerHTML = `
    <div class="avatar">${role === "user" ? "তু" : "শি"}</div>
    <div class="bubble">${html}</div>
  `;
  messagesEl.appendChild(wrap);
  scrollToBottom();
  return wrap;
}

async function apiFetch(path, options = {}) {
  const resp = await fetch(API_BASE + path, {
    ...options,
    headers: {
      "X-Session-Id": SESSION_ID,
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    let detail = "Something went wrong.";
    try {
      detail = (await resp.json()).detail || detail;
    } catch (_) {}
    throw new Error(detail);
  }
  return resp.json();
}

// --- File upload -------------------------------------------------------------
function renderFileList() {
  fileListEl.innerHTML = "";
  if (uploadedFiles.length === 0) {
    fileListEl.innerHTML = `<li class="file-list-empty">এখনো কোনো ফাইল আপলোড করা হয়নি।</li>`;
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

async function refreshFiles() {
  try {
    uploadedFiles = await apiFetch("/api/files");
  } catch (_) {
    uploadedFiles = [];
  }
  renderFileList();
}
refreshFiles();

async function uploadFile(file) {
  const formData = new FormData();
  formData.append("file", file);
  composerStatus.textContent = `আপলোড হচ্ছে: ${file.name}...`;
  composerStatus.classList.remove("error");
  try {
    const info = await apiFetch("/api/upload", { method: "POST", body: formData });
    uploadedFiles.push(info);
    renderFileList();
    composerStatus.textContent = `✓ ${file.name} পড়া হয়েছে — এখন এটা নিয়ে প্রশ্ন করতে পারো।`;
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

fileInput.addEventListener("change", () => {
  if (fileInput.files.length) uploadFile(fileInput.files[0]);
  fileInput.value = "";
});

["dragenter", "dragover"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  })
);
["dragleave", "drop"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
  })
);
dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files[0];
  if (file) uploadFile(file);
});

// --- Research (web search) toggle ---------------------------------------
searchToggle.addEventListener("click", () => {
  researchMode = !researchMode;
  searchToggle.setAttribute("aria-checked", String(researchMode));
});

// --- Reset session -------------------------------------------------------
resetBtn.addEventListener("click", async () => {
  if (!confirm("সব ফাইল আর চ্যাট history মুছে নতুন করে শুরু করবে — নিশ্চিত?")) return;
  try {
    await apiFetch("/api/session", { method: "DELETE" });
  } catch (_) {}
  uploadedFiles = [];
  renderFileList();
  messagesEl.innerHTML = "";
  addMessage(
    "ai",
    formatReply("ঠিক আছে, আমরা নতুন করে শুরু করলাম। কী নিয়ে সাহায্য লাগবে?")
  );
});

// --- Sidebar (mobile) ------------------------------------------------------
sidebarToggle.addEventListener("click", () => sidebar.classList.toggle("open"));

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

  const thinkingBubble = addMessage("ai", "…", { thinking: true });

  try {
    const data = await apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, use_search: researchMode }),
    });

    thinkingBubble.classList.remove("thinking");
    const searchTag = data.used_search
      ? `<span class="file-tag">🔎 web research</span>`
      : "";
    thinkingBubble.querySelector(".bubble").innerHTML =
      searchTag + formatReply(data.reply);
  } catch (err) {
    thinkingBubble.classList.remove("thinking");
    thinkingBubble.querySelector(".bubble").classList.add("error");
    thinkingBubble.querySelector(".bubble").innerHTML = `<p>⚠ ${escapeHtml(
      err.message
    )}</p>`;
  } finally {
    sendBtn.disabled = false;
    scrollToBottom();
  }
});

// --- Voice input (Web Speech API — free, runs entirely in-browser) --------
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (!SpeechRecognition) {
  micBtn.disabled = true;
  micBtn.title = "এই ব্রাউজারে voice input সাপোর্ট করে না (Chrome ব্যবহার করো)";
} else {
  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;

  let listening = false;

  recognition.onstart = () => {
    listening = true;
    micBtn.classList.add("listening");
    composerStatus.textContent = "শুনছি... বলো।";
    composerStatus.classList.remove("error");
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
    if (composerStatus.textContent === "শুনছি... বলো।") composerStatus.textContent = "";
  };

  micBtn.addEventListener("click", () => {
    if (listening) {
      recognition.stop();
      return;
    }
    recognition.lang = voiceLang.value;
    recognition.start();
  });
}
