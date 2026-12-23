const ACTIVITY_PAGE_URL = "https://www.lumao.world/notification?tab=activity";

const els = {
  statusText: document.getElementById("statusText"),
  statusDot: document.getElementById("statusDot"),
  feedback: document.getElementById("feedback"),
  btnCheck: document.getElementById("btnCheck"),
  btnTest: document.getElementById("btnTest"),
  btnOpen: document.getElementById("btnOpen"),
  optEnabled: document.getElementById("optEnabled"),
  optInteraction: document.getElementById("optInteraction"),
  optNewCard: document.getElementById("optNewCard"),
  optFavUpdate: document.getElementById("optFavUpdate"),
  optInterval: document.getElementById("optInterval"),
  optEmailEnabled: document.getElementById("optEmailEnabled"),
  optEmailUrl: document.getElementById("optEmailUrl"),
  optEmailSecret: document.getElementById("optEmailSecret"),
  optWebhookType: document.getElementById("optWebhookType"),
  optWebhookUrl: document.getElementById("optWebhookUrl"),
  webhookUrlRow: document.getElementById("webhookUrlRow"),
  lastCheckLabel: document.getElementById("lastCheckLabel"),
  noticeList: document.getElementById("noticeList")
};

function showFeedback(text, isErr = false) {
  els.feedback.textContent = text;
  els.feedback.classList.toggle("err", isErr);
  els.feedback.classList.remove("hidden");
}

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function renderState() {
  const data = await chrome.storage.local.get([
    "settings",
    "authToken",
    "authExpired",
    "lastCheckedAt",
    "lastError",
    "latestItems"
  ]);

  const settings = {
    enabled: true,
    intervalMinutes: 15,
    notifyNewCard: true,
    notifyFavUpdate: true,
    notifyInteraction: true,
    emailEnabled: true,
    emailBridgeUrl: "",
    emailSecret: "",
    webhookType: "none",
    webhookUrl: "",
    ...(data.settings || {})
  };

  els.optEnabled.checked = Boolean(settings.enabled);
  els.optInteraction.checked = Boolean(settings.notifyInteraction);
  els.optNewCard.checked = Boolean(settings.notifyNewCard);
  els.optFavUpdate.checked = Boolean(settings.notifyFavUpdate);
  els.optInterval.value = String(settings.intervalMinutes || 15);
  els.optEmailEnabled.checked = Boolean(settings.emailEnabled);
  els.optEmailUrl.value = settings.emailBridgeUrl || "";
  els.optEmailSecret.value = settings.emailSecret || "";
  els.optWebhookType.value = settings.webhookType || "none";
  els.optWebhookUrl.value = settings.webhookUrl || "";
  els.webhookUrlRow.classList.toggle("hidden", settings.webhookType === "none");

  if (!data.authToken) {
    els.statusText.textContent = "等待登录态（请刷新一次 lumeow 网页）";
    els.statusDot.className = "dot dot-wait";
  } else if (data.authExpired) {
    els.statusText.textContent = "登录已过期，请刷新一次 lumeow 网页";
    els.statusDot.className = "dot dot-err";
  } else if (!settings.enabled) {
    els.statusText.textContent = "已暂停定时检查";
    els.statusDot.className = "dot dot-wait";
  } else {
    els.statusText.textContent = `双板块监听中 · 每 ${settings.intervalMinutes} 分钟检查`;
    els.statusDot.className = "dot dot-ok";
  }

  if (data.lastCheckedAt) {
    els.lastCheckLabel.textContent = `上次检查 ${formatTime(data.lastCheckedAt)}`;
  }

  if (data.lastError) {
    showFeedback(data.lastError, true);
  }

  const items = Array.isArray(data.latestItems) ? data.latestItems : [];
  if (items.length === 0) {
    els.noticeList.innerHTML =
      '<p class="empty">打开或刷新一次 lumeow 网页后，这里会自动同步「互动」与「动态」最新消息。</p>';
  } else {
    els.noticeList.innerHTML = items
      .map((item) => {
        let tagClass = "tag tag-new";
        if (item.category === "interaction") tagClass = "tag tag-int";
        else if (Number(item.noticeType) === 2) tagClass = "tag tag-upd";
        const replyLine = item.content
          ? `<div class="notice-reply">${escapeHtml(item.content)}</div>`
          : "";
        return `
          <div class="notice-item">
            <div class="notice-top">
              <span class="notice-author">${escapeHtml(item.actor)}</span>
              <span class="${tagClass}">${escapeHtml(item.tagText)}</span>
            </div>
            <div class="notice-card">「${escapeHtml(item.cardName)}」</div>
            ${replyLine}
            <div class="notice-time">${escapeHtml(item.createTime)}</div>
          </div>
        `;
      })
      .join("");
  }
}

async function saveSettings() {
  const settings = {
    enabled: els.optEnabled.checked,
    notifyInteraction: els.optInteraction.checked,
    notifyNewCard: els.optNewCard.checked,
    notifyFavUpdate: els.optFavUpdate.checked,
    intervalMinutes: Number(els.optInterval.value) || 15,
    emailEnabled: els.optEmailEnabled.checked,
    emailBridgeUrl: els.optEmailUrl.value.trim(),
    emailSecret: els.optEmailSecret.value.trim(),
    webhookType: els.optWebhookType.value,
    webhookUrl: els.optWebhookUrl.value.trim()
  };
  els.webhookUrlRow.classList.toggle("hidden", settings.webhookType === "none");
  await chrome.runtime.sendMessage({ type: "UPDATE_SETTINGS", settings });
  await renderState();
}

[
  els.optEnabled,
  els.optInteraction,
  els.optNewCard,
  els.optFavUpdate,
  els.optInterval,
  els.optEmailEnabled,
  els.optEmailUrl,
  els.optEmailSecret,
  els.optWebhookType,
  els.optWebhookUrl
].forEach((el) => el.addEventListener("change", saveSettings));

els.btnCheck.addEventListener("click", async () => {
  els.btnCheck.disabled = true;
  els.btnCheck.textContent = "检查中...";
  try {
    const res = await chrome.runtime.sendMessage({ type: "CHECK_NOW" });
    if (res && res.ok) {
      if (res.isFirstSeed) {
        showFeedback(`已同步 ${res.actCount} 条动态和 ${res.intCount} 条互动，之后有新消息会自动提醒。`);
      } else if (res.newCount > 0) {
        showFeedback(`发现 ${res.newCount} 条新消息，已弹出提醒并触发邮件发送！`);
      } else {
        showFeedback(`检查完成（动态 ${res.actCount} / 互动 ${res.intCount}），暂时没有新消息。`);
      }
    } else {
      showFeedback((res && res.message) || "检查失败，请先刷新 lumeow 网页。", true);
    }
  } finally {
    els.btnCheck.disabled = false;
    els.btnCheck.textContent = "立即检查";
    await renderState();
  }
});

els.btnTest.addEventListener("click", async () => {
  els.btnTest.disabled = true;
  els.btnTest.textContent = "发送中...";
  try {
    await saveSettings();
    const res = await chrome.runtime.sendMessage({ type: "TEST_NOTIFY" });
    if (res && res.emailRes) {
      if (res.emailRes.ok) {
        showFeedback("桌面弹窗已触发，测试邮件已发送！请前往你的收件箱查收。");
      } else if (res.emailRes.skipped) {
        showFeedback("桌面弹窗已触发（尚未填写 Apps Script 邮件链接，暂未发信）。");
      } else {
        showFeedback(`桌面弹窗已触发，但邮件发送失败：${res.emailRes.message}`, true);
      }
    }
  } finally {
    els.btnTest.disabled = false;
    els.btnTest.textContent = "测试弹窗与邮件";
  }
});

els.btnOpen.addEventListener("click", () => {
  chrome.tabs.create({ url: ACTIVITY_PAGE_URL });
});

chrome.runtime.sendMessage({ type: "CLEAR_BADGE" });
renderState();
