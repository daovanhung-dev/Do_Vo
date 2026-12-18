const apiBase = (window.DO_VO_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");
const token = new URLSearchParams(window.location.hash.slice(1)).get("t");
const privateButton = document.querySelector("#private-view");
const consentStatus = document.querySelector("#consent-status");
const responseNote = document.querySelector("#response-note");
const choiceButtons = [...document.querySelectorAll("[data-choice]")];
const forgivenessButton = document.querySelector('[data-choice="forgive"]');
const secondaryChoiceButtons = choiceButtons.filter((button) => button !== forgivenessButton);
const music = document.querySelector("#background-music");
const musicToggle = document.querySelector("#music-toggle");
const catHost = document.querySelector("#lively-cat");
let trackingAllowed = Boolean(token);
let consentToken = "";
let queuedChoices = [];
let musicManuallyPaused = false;
let secondaryPressCount = 0;
let catHoverCount = 0;
let catMascot = null;

function initializeCat() {
  if (!catHost || !window.LivelyMascot?.createMascot) return;
  catMascot = window.LivelyMascot.createMascot(catHost, {
    type: "cat",
    size: 112,
    followCursor: true,
    viewMode: "3d",
    animated: true,
    hopInterval: null,
  });
  updateCatMood();
}

function updateCatMood() {
  if (!catMascot) return;
  let emotion = "35";
  if (catHoverCount === 0) emotion = "10";
  else if (catHoverCount < 3) emotion = "02";
  else if (catHoverCount < 6) emotion = "12";
  catMascot.setEmotion(emotion);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeCat, { once: true });
} else {
  initializeCat();
}

function endpoint(path) {
  return `${apiBase}${path}`;
}

function setConsentStatus(message) {
  if (consentStatus) consentStatus.textContent = message;
}

async function sendEvent(path, body, bearer = "") {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const response = await fetch(endpoint(`/api/invite/${encodeURIComponent(token)}/${path}`), {
    method: "POST",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.detail || "Lưu chưa thành công.");
  return result;
}

function growForgivenessButton(pressCount) {
  if (!forgivenessButton) return;
  if (pressCount < 4) {
    forgivenessButton.style.fontSize = `${1 + pressCount * 0.16}rem`;
    forgivenessButton.style.minHeight = `${76 + pressCount * 18}px`;
    forgivenessButton.style.transform = `scale(${1 + pressCount * 0.12})`;
    forgivenessButton.style.zIndex = "5";
    return;
  }

  if (!forgivenessButton.classList.contains("promise-cover")) {
    document.body.append(forgivenessButton);
    forgivenessButton.classList.add("promise-cover");
  }
  const progress = (pressCount - 3) / 7;
  forgivenessButton.style.width = `${70 + progress * 30}vw`;
  forgivenessButton.style.height = pressCount === 10 ? "100dvh" : `${36 + progress * 64}vh`;
  forgivenessButton.style.fontSize = `${1.5 + progress * 3}rem`;
  forgivenessButton.style.borderRadius = `${18 * (1 - progress)}px`;
  forgivenessButton.style.minHeight = "0";
  forgivenessButton.style.transform = "translate(-50%, -50%)";
}

function randomizeSecondaryButton(button, shrink) {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  if (button.hidden) return;
  const rect = button.getBoundingClientRect();
  const baseWidth = Number(button.dataset.originalWidth) || rect.width;
  const baseHeight = Number(button.dataset.originalHeight) || rect.height;
  button.dataset.originalWidth = String(baseWidth);
  button.dataset.originalHeight = String(baseHeight);

  if (!button.classList.contains("choice-dodging")) {
    document.body.append(button);
    button.classList.add("choice-dodging");
    button.style.width = `${baseWidth}px`;
    button.style.height = `${baseHeight}px`;
  }

  const displayedWidth = baseWidth * shrink;
  const displayedHeight = baseHeight * shrink;
  const maxLeft = Math.max(8, viewportWidth - displayedWidth - 8);
  const maxTop = Math.max(8, viewportHeight - displayedHeight - 8);
  button.style.left = `${8 + Math.random() * Math.max(0, maxLeft - 8)}px`;
  button.style.top = `${8 + Math.random() * Math.max(0, maxTop - 8)}px`;
  button.style.transform = `scale(${shrink})`;
}

function moveSecondaryButtons(pressCount) {
  const shrink = Math.max(0.18, 1 - pressCount * 0.08);
  secondaryChoiceButtons.forEach((button) => randomizeSecondaryButton(button, shrink));

  if (pressCount >= 10) {
    secondaryChoiceButtons.forEach((button) => {
      button.disabled = true;
      button.hidden = true;
      button.setAttribute("aria-hidden", "true");
    });
  }
}

if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
  secondaryChoiceButtons.forEach((button) => {
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      catHoverCount += 1;
      updateCatMood();
      if (secondaryPressCount < 10 && !button.hidden) {
        const shrink = Math.max(0.18, 1 - secondaryPressCount * 0.08);
        randomizeSecondaryButton(button, shrink);
      }
    });
  });
}

if (privateButton) {
  privateButton.addEventListener("click", () => {
    trackingAllowed = false;
    queuedChoices = [];
    privateButton.disabled = true;
    setConsentStatus("Đã dừng ghi nhận các lựa chọn tiếp theo. Thời điểm mở đã được lưu.");
    if (responseNote) responseNote.textContent = "Chồng sẽ tôn trọng lựa chọn của em.";
  });
}

choiceButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const choice = button.dataset.choice;
    if (choice !== "forgive" && secondaryPressCount < 10) {
      secondaryPressCount += 1;
      growForgivenessButton(secondaryPressCount);
      moveSecondaryButtons(secondaryPressCount);
    }
    const notes = {
      forgive: "Cảm ơn em đã cho chồng cơ hội. Chồng sẽ chứng minh bằng những điều mình làm mỗi ngày. ♡",
      think: "Em cứ dành thời gian nhé. Khi nào sẵn sàng, chồng sẽ lắng nghe.",
      not_ready: "Chồng tôn trọng câu trả lời của em. Khi nào muốn nói chuyện, chồng sẽ ở đây để lắng nghe.",
    };
    responseNote.textContent = notes[choice];
    choiceButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    if (!trackingAllowed) return;
    if (!consentToken) {
      queuedChoices.push(choice);
      return;
    }
    try {
      await sendEvent("response", { choice }, consentToken);
    } catch {
      responseNote.textContent += " Lựa chọn này chưa lưu được, nên chồng chưa xem được trong trang quản trị.";
    }
  });
});

function updateMusicToggle(playing, label = playing ? "Tắt nhạc nền" : "Bật nhạc nền") {
  if (!musicToggle) return;
  musicToggle.setAttribute("aria-pressed", String(playing));
  musicToggle.querySelector("span").textContent = label;
}

async function startMusic() {
  if (!music) return;
  if (!music.paused || musicManuallyPaused) return;
  try {
    await music.play();
    updateMusicToggle(true);
  } catch {
    updateMusicToggle(false, "Chạm để phát nhạc");
  }
}

if (music) {
  music.addEventListener("playing", () => updateMusicToggle(true));
  music.addEventListener("pause", () => updateMusicToggle(false));
}

if (musicToggle && music) {
  musicToggle.addEventListener("click", async () => {
    if (music.paused) {
      musicManuallyPaused = false;
      await startMusic();
    } else {
      musicManuallyPaused = true;
      music.pause();
      updateMusicToggle(false);
    }
  });
}

function startMusicAfterGesture(event) {
  if (event.target instanceof Element && event.target.closest("#music-toggle")) return;
  void startMusic();
}

if (music) {
  document.addEventListener("pointerdown", startMusicAfterGesture, { once: true });
  document.addEventListener("keydown", startMusicAfterGesture, { once: true });
}

async function initialize() {
  if (!token) {
    trackingAllowed = false;
    if (privateButton) privateButton.hidden = true;
    setConsentStatus("Liên kết này không có mã mời nên hoạt động sẽ không được ghi nhận.");
    return;
  }

  try {
    const result = await sendEvent("open");
    consentToken = result.consent_token;
    if (!trackingAllowed) {
      setConsentStatus("Thời điểm mở đã lưu; ghi nhận lựa chọn tiếp theo đã được dừng.");
      return;
    }
    setConsentStatus("Đã ghi nhận thời điểm mở. Em có thể dừng ghi nhận lựa chọn tiếp theo.");
    if (queuedChoices.length && trackingAllowed) {
      const choicesToSave = queuedChoices;
      queuedChoices = [];
      for (const choice of choicesToSave) {
        await sendEvent("response", { choice }, consentToken);
      }
    }
  } catch {
    trackingAllowed = false;
    setConsentStatus("Chưa kết nối được Neon; lượt mở và lựa chọn chưa được lưu.");
  }
}

void startMusic();
initialize();
