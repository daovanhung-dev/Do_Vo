const apiBase = (window.DO_VO_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");
const token = new URLSearchParams(window.location.hash.slice(1)).get("t");
const privateButton = document.querySelector("#private-view");
const consentStatus = document.querySelector("#consent-status");
const responseNote = document.querySelector("#response-note");
const choiceButtons = [...document.querySelectorAll("[data-choice]")];
const music = document.querySelector("#background-music");
const musicToggle = document.querySelector("#music-toggle");
let trackingAllowed = Boolean(token);
let consentToken = "";
let queuedChoices = [];
let musicManuallyPaused = false;

function endpoint(path) {
  return `${apiBase}${path}`;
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

privateButton.addEventListener("click", () => {
  trackingAllowed = false;
  queuedChoices = [];
  privateButton.disabled = true;
  consentStatus.textContent = "Đã dừng ghi nhận các lựa chọn tiếp theo. Thời điểm mở đã được lưu.";
  responseNote.textContent = "Chồng sẽ tôn trọng lựa chọn của em.";
});

choiceButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const choice = button.dataset.choice;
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
  musicToggle.setAttribute("aria-pressed", String(playing));
  musicToggle.querySelector("span").textContent = label;
}

async function startMusic() {
  if (!music.paused || musicManuallyPaused) return;
  try {
    await music.play();
    updateMusicToggle(true);
  } catch {
    updateMusicToggle(false, "Chạm để phát nhạc");
  }
}

music.addEventListener("playing", () => updateMusicToggle(true));
music.addEventListener("pause", () => updateMusicToggle(false));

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

function startMusicAfterGesture(event) {
  if (event.target instanceof Element && event.target.closest("#music-toggle")) return;
  void startMusic();
}

document.addEventListener("pointerdown", startMusicAfterGesture, { once: true });
document.addEventListener("keydown", startMusicAfterGesture, { once: true });

async function initialize() {
  if (!token) {
    trackingAllowed = false;
    privateButton.hidden = true;
    consentStatus.textContent = "Liên kết này không có mã mời nên hoạt động sẽ không được ghi nhận.";
    return;
  }

  try {
    const result = await sendEvent("open");
    consentToken = result.consent_token;
    if (!trackingAllowed) {
      consentStatus.textContent = "Thời điểm mở đã lưu; ghi nhận lựa chọn tiếp theo đã được dừng.";
      return;
    }
    consentStatus.textContent = "Đã ghi nhận thời điểm mở. Em có thể dừng ghi nhận lựa chọn tiếp theo.";
    if (queuedChoices.length && trackingAllowed) {
      const choicesToSave = queuedChoices;
      queuedChoices = [];
      for (const choice of choicesToSave) {
        await sendEvent("response", { choice }, consentToken);
      }
    }
  } catch {
    trackingAllowed = false;
    consentStatus.textContent = "Chưa kết nối được Neon; lượt mở và lựa chọn chưa được lưu.";
  }
}

void startMusic();
initialize();
