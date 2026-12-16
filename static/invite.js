const apiBase = (window.DO_VO_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");
const token = new URLSearchParams(window.location.hash.slice(1)).get("t");
const gate = document.querySelector("#consent-gate");
const allowButton = document.querySelector("#allow-tracking");
const privateButton = document.querySelector("#private-view");
const consentStatus = document.querySelector("#consent-status");
const responseNote = document.querySelector("#response-note");
const choiceButtons = [...document.querySelectorAll("[data-choice]")];
const music = document.querySelector("#background-music");
const musicToggle = document.querySelector("#music-toggle");
let trackingAllowed = false;
let consentToken = "";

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

function openLetter() {
  if (gate.open) gate.close();
  document.querySelector(".letter-card").classList.add("is-open");
  document.querySelector("[data-choice]").focus({ preventScroll: true });
}

allowButton.addEventListener("click", async () => {
  allowButton.disabled = true;
  privateButton.disabled = true;
  consentStatus.textContent = "Đang lưu thời điểm mở…";
  try {
    const result = await sendEvent("open");
    consentToken = result.consent_token;
    trackingAllowed = Boolean(consentToken);
    consentStatus.textContent = "Đã ghi nhận. Chúc em đọc lời nhắn thật thoải mái.";
    openLetter();
  } catch {
    consentStatus.textContent = "Chưa lưu được lượt mở. Em có thể thử lại hoặc xem mà không ghi nhận.";
    allowButton.disabled = false;
    privateButton.disabled = false;
  }
});

privateButton.addEventListener("click", () => {
  trackingAllowed = false;
  responseNote.textContent = "Chế độ riêng tư đang bật: lựa chọn của em chỉ hiện trên trình duyệt này.";
  openLetter();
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
    try {
      await sendEvent("response", { choice }, consentToken);
    } catch {
      responseNote.textContent += " Lựa chọn này chưa lưu được, nên chồng chưa xem được trong trang quản trị.";
    }
  });
});

musicToggle.addEventListener("click", async () => {
  if (music.paused) {
    try {
      await music.play();
      musicToggle.setAttribute("aria-pressed", "true");
      musicToggle.querySelector("span").textContent = "Tắt nhạc nền";
    } catch {
      musicToggle.querySelector("span").textContent = "Không phát được nhạc";
    }
  } else {
    music.pause();
    musicToggle.setAttribute("aria-pressed", "false");
    musicToggle.querySelector("span").textContent = "Bật nhạc nền";
  }
});

async function initialize() {
  gate.showModal();
  if (!token) {
    allowButton.disabled = true;
    consentStatus.textContent = "Liên kết thiếu mã mời; em vẫn có thể xem riêng tư.";
  }
}

initialize();
