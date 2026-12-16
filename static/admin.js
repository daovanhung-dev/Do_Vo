const apiBase = (window.DO_VO_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");
const loginPanel = document.querySelector("#login-panel");
const dashboard = document.querySelector("#dashboard");
const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");
const dashboardMessage = document.querySelector("#dashboard-message");
const inviteRows = document.querySelector("#invite-rows");
const eventList = document.querySelector("#event-list");
const createdLink = document.querySelector("#created-link");
const shareUrl = document.querySelector("#share-url");
const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const responseLabels = {
  forgive: "Đồng ý tha lỗi",
  think: "Suy nghĩ thêm",
  not_ready: "Không đồng ý",
};

async function api(path, options = {}, authenticated = true) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (authenticated) {
    const accessToken = sessionStorage.getItem("do_vo_admin");
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch(`${apiBase}${path}`, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || "Có lỗi kết nối. Hãy thử lại.");
  return body;
}

function showDashboard() {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  document.querySelector("#logout-button").hidden = false;
}

function formatDate(value) {
  return value ? dateFormatter.format(new Date(value)) : "Chưa có";
}

function makeCell(text, className = "") {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function renderInvites(invites) {
  document.querySelector("#invite-count").textContent = `${invites.length} liên kết`;
  inviteRows.replaceChildren();
  if (!invites.length) {
    const row = document.createElement("tr");
    const cell = makeCell("Chưa có liên kết. Tạo một liên kết để bắt đầu.", "empty-state");
    cell.colSpan = 4;
    row.append(cell);
    inviteRows.append(row);
    return;
  }
  invites.forEach((invite) => {
    const row = document.createElement("tr");
    row.append(
      makeCell(formatDate(invite.created_at)),
      makeCell(String(invite.open_count)),
      makeCell(formatDate(invite.last_opened_at)),
      makeCell(`Tha lỗi ${invite.forgive_count} · Suy nghĩ ${invite.think_count} · Chưa đồng ý ${invite.not_ready_count}`),
    );
    inviteRows.append(row);
  });
}

function renderEvents(events) {
  eventList.replaceChildren();
  if (!events.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Chưa có sự kiện nào.";
    eventList.append(empty);
    return;
  }
  events.forEach((event) => {
    const item = document.createElement("article");
    item.className = "event-item";
    const marker = document.createElement("span");
    marker.className = event.event_type === "opened" ? "event-marker marker-open" : "event-marker marker-choice";
    marker.setAttribute("aria-hidden", "true");
    const detail = document.createElement("div");
    detail.className = "event-detail";
    const title = document.createElement("strong");
    title.textContent = event.event_type === "opened" ? "Mở lời nhắn" : (responseLabels[event.response] || "Lựa chọn");
    const subtitle = document.createElement("span");
    subtitle.textContent = `${event.label} · ${formatDate(event.created_at)}`;
    detail.append(title, subtitle);
    item.append(marker, detail);
    eventList.append(item);
  });
}

async function refreshDashboard() {
  dashboardMessage.textContent = "Đang tải dữ liệu…";
  try {
    const data = await api("/api/admin/data");
    renderInvites(data.invites);
    renderEvents(data.events);
    dashboardMessage.textContent = "Dữ liệu vừa được đồng bộ với Neon.";
  } catch (error) {
    dashboardMessage.textContent = error.message;
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginMessage.textContent = "Đang đăng nhập…";
  const password = new FormData(loginForm).get("password");
  try {
    const result = await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }, false);
    sessionStorage.setItem("do_vo_admin", result.access_token);
    showDashboard();
    await refreshDashboard();
  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

document.querySelector("#create-link").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  dashboardMessage.textContent = "Đang tạo liên kết…";
  try {
    const result = await api("/api/admin/invites", { method: "POST", body: "{}" });
    const invitation = new URL("./index.html", window.location.href);
    invitation.hash = new URLSearchParams({ t: result.token }).toString();
    shareUrl.value = invitation.href;
    createdLink.hidden = false;
    dashboardMessage.textContent = "Liên kết đã được lưu trong Neon.";
    await refreshDashboard();
  } catch (error) {
    dashboardMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#copy-link").addEventListener("click", async () => {
  const message = document.querySelector("#copy-message");
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    message.textContent = "Đã sao chép liên kết.";
  } catch {
    shareUrl.select();
    message.textContent = "Hãy sao chép liên kết đang được chọn.";
  }
});

document.querySelector("#reset-data").addEventListener("click", async () => {
  const confirmed = window.confirm("Xóa toàn bộ liên kết và nhật ký đã lưu? Thao tác này không thể hoàn tác.");
  if (!confirmed) return;
  dashboardMessage.textContent = "Đang xóa dữ liệu…";
  try {
    await api("/api/admin/data", { method: "DELETE" });
    createdLink.hidden = true;
    shareUrl.value = "";
    await refreshDashboard();
    dashboardMessage.textContent = "Đã xóa toàn bộ liên kết và nhật ký.";
  } catch (error) {
    dashboardMessage.textContent = error.message;
  }
});

document.querySelector("#logout-button").addEventListener("click", () => {
  sessionStorage.removeItem("do_vo_admin");
  dashboard.hidden = true;
  loginPanel.hidden = false;
  document.querySelector("#logout-button").hidden = true;
  loginMessage.textContent = "Đã đăng xuất.";
});

if (sessionStorage.getItem("do_vo_admin")) {
  api("/api/admin/data")
    .then((data) => {
      showDashboard();
      renderInvites(data.invites);
      renderEvents(data.events);
      dashboardMessage.textContent = "Dữ liệu vừa được đồng bộ với Neon.";
    })
    .catch((error) => {
      sessionStorage.removeItem("do_vo_admin");
      loginMessage.textContent = error.message;
    });
}
