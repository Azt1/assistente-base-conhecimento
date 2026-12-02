const form = document.querySelector("#search-form");
const questionInput = document.querySelector("#question");
const questionCounter = document.querySelector("#question-counter");
const results = document.querySelector("#results");
const consentRow = document.querySelector("#consent-row");
const consent = document.querySelector("#consent");
const limitRow = document.querySelector("#limit-row");
const resultLimit = document.querySelector("#result-limit");
const limitDescription = document.querySelector("#limit-description");
const submitButton = form.querySelector("button[type=submit]");
const statusMessage = document.querySelector("#model-status");
const modes = document.querySelectorAll('input[name="mode"]');
let modelConfigured = null;
let requestVersion = 0;

questionInput.addEventListener("input", () => {
  requestVersion += 1;
  questionCounter.textContent = `${questionInput.value.length}/500`;
  results.replaceChildren();
  results.setAttribute("aria-busy", "false");
  submitButton.disabled = false;
  submitButton.textContent = selectedMode() === "chat" ? "Perguntar à IA" : "Pesquisar";
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => {
    questionInput.value = button.dataset.question;
    questionInput.dispatchEvent(new Event("input", { bubbles: true }));
    questionInput.focus();
  });
});

function selectedMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

function updateModeStatus() {
  statusMessage.textContent = modelConfigured === null
    ? "Verificando se a IA está configurada..."
    : modelConfigured
      ? "A integração com IA está configurada no servidor."
      : "A IA ainda não está configurada; a busca local continua disponível.";
}

modes.forEach((mode) => mode.addEventListener("change", () => {
  const wantsChat = selectedMode() === "chat";
  if (!wantsChat) consent.checked = false;
  consentRow.hidden = !wantsChat;
  limitDescription.textContent = wantsChat ? "Enviar até" : "Mostrar até";
  submitButton.textContent = wantsChat ? "Perguntar à IA" : "Pesquisar";
  if (wantsChat) updateModeStatus();
  else statusMessage.textContent = "";
}));

fetch("/api/status")
  .then((response) => response.json())
  .then((status) => {
    modelConfigured = status.ia_configurada;
    if (selectedMode() === "chat") updateModeStatus();
  })
  .catch(() => {
    modelConfigured = false;
    if (selectedMode() === "chat") updateModeStatus();
  });

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const pergunta = questionInput.value.trim();
  if (pergunta.length < 3) return;
  const useChat = selectedMode() === "chat";
  const currentRequest = ++requestVersion;
  if (useChat && !consent.checked) {
    statusMessage.textContent = "Marque a autorização antes de enviar a pergunta ao provedor.";
    consent.focus();
    return;
  }

  results.replaceChildren();
  results.setAttribute("aria-busy", "true");
  submitButton.disabled = true;
  submitButton.textContent = "Consultando...";
  const loading = document.createElement("p");
  loading.textContent = useChat ? "Consultando a IA..." : "Buscando nos documentos...";
  results.append(loading);

  try {
    const response = await fetch(useChat ? "/api/chat" : "/api/busca", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(useChat
        ? { pergunta, autoriza_envio: true, limite: Number(resultLimit.value) }
        : { pergunta, limite: Number(resultLimit.value) }),
    });
    const data = await response.json();
    if (currentRequest !== requestVersion) return;
    results.replaceChildren();

    if (!response.ok) {
      const messages = {
        400: "Autorize o envio da pergunta para usar o modo IA.",
        422: "Revise sua pergunta e tente novamente.",
        429: "Já há consultas à IA em andamento. Tente de novo em instantes.",
        502: "A IA não respondeu agora. Tente novamente mais tarde.",
        503: "A integração com IA ainda não foi configurada no servidor.",
      };
      throw new Error(messages[response.status] || "Não foi possível concluir a consulta.");
    }
    if (data.fontes.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.className = "empty-state";
      const heading = document.createElement("h2");
      const message = document.createElement("p");
      heading.textContent = "Não encontrei uma fonte para essa pergunta";
      message.textContent = data.resposta || "Tente perguntar sobre entregas, trocas ou atendimento.";
      emptyState.append(heading, message);
      results.append(emptyState);
      return;
    }

    if (data.resposta) {
      const answer = document.createElement("p");
      answer.className = "assistant-answer";
      answer.textContent = data.resposta;
      results.append(answer);
    }
    const heading = document.createElement("h2");
    heading.textContent = data.resposta
      ? `Fontes consultadas (${data.fontes.length})`
      : `Encontrei ${data.fontes.length} ${data.fontes.length === 1 ? "documento relacionado" : "documentos relacionados"}`;
    results.append(heading);
    for (const source of data.fontes) {
      const card = document.createElement("article");
      card.className = "source-card";
      const title = document.createElement("h3");
      const text = document.createElement("p");
      const citation = document.createElement("small");
      title.textContent = source.titulo;
      text.textContent = source.texto;
      citation.textContent = `Documento: ${source.id}`;
      card.append(title, text, citation);
      results.append(card);
    }
  } catch (cause) {
    if (currentRequest !== requestVersion) return;
    results.replaceChildren();
    const error = document.createElement("p");
    error.textContent = cause instanceof TypeError
      ? "Não consegui acessar o servidor. Confira se ele está ligado e tente de novo."
      : cause.message;
    results.append(error);
  } finally {
    if (currentRequest === requestVersion) {
      results.setAttribute("aria-busy", "false");
      submitButton.disabled = false;
      submitButton.textContent = selectedMode() === "chat" ? "Perguntar à IA" : "Pesquisar";
    }
  }
});
