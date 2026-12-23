const ACTIVITY_API_URL = "https://api.lumao.world/lm/api/notice/activity/list?pageSize=20";
const INTERACT_API_URL = "https://api.lumao.world/lm/api/notice/comment/list?pageNo=1&pageSize=20";
const ACTIVITY_PAGE_URL = "https://www.lumao.world/notification?tab=activity";
const INTERACT_PAGE_URL = "https://www.lumao.world/notification";
const ALARM_NAME = "lumeow_poll_all";
const FETCH_TIMEOUT_MS = 15000;

const DEFAULT_SETTINGS = {
  enabled: true,
  intervalMinutes: 15,
  notifyNewCard: true,       // 动态：关注作者发布新卡 (noticeType === 1)
  notifyFavUpdate: true,     // 动态：收藏的角色卡更新 (noticeType === 2)
  notifyInteraction: true,   // 互动：评论/回复等互动消息
  emailEnabled: true,
  emailBridgeUrl: "",        // Google Apps Script Web App URL
  emailSecret: "",           // 自定义暗号
  webhookType: "none",       // "none" | "discord" | "bark"
  webhookUrl: ""
};

let checkInProgress = false;

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(`请求超时（>${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function getSettings() {
  const data = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
}

async function ensureAlarm() {
  const settings = await getSettings();
  await chrome.alarms.clear(ALARM_NAME);
  if (settings.enabled) {
    const period = Math.max(5, Number(settings.intervalMinutes) || 15);
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: period });
  }
}

// 定时器自愈：防止浏览器休眠/崩溃/更新后 alarm 意外丢失，且不打断正常倒计时
async function ensureAlarmIfMissing() {
  const settings = await getSettings();
  if (!settings.enabled) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }
  const expectedPeriod = Math.max(5, Number(settings.intervalMinutes) || 15);
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing || existing.periodInMinutes !== expectedPeriod) {
    await chrome.alarms.clear(ALARM_NAME);
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: expectedPeriod });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get("settings");
  if (!data.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  await ensureAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
});

// 自动捕获浏览器发往 api.lumao.world 的 Authorization 请求头（只读、仅存本地）
chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    if (!details.requestHeaders) return;
    const authHeader = details.requestHeaders.find(
      (h) => h.name && h.name.toLowerCase() === "authorization"
    );
    if (authHeader && authHeader.value && authHeader.value.trim()) {
      handleCapturedToken(authHeader.value.trim());
    }
  },
  { urls: ["https://api.lumao.world/*"] },
  ["requestHeaders", "extraHeaders"]
);

async function handleCapturedToken(token) {
  await ensureAlarmIfMissing();

  const state = await chrome.storage.local.get([
    "authToken",
    "authExpired",
    "lastCheckedAt"
  ]);

  const tokenChanged = state.authToken !== token;
  const wasExpired = Boolean(state.authExpired);

  if (tokenChanged || wasExpired) {
    await chrome.storage.local.set({
      authToken: token,
      authUpdatedAt: Date.now(),
      authExpired: false,
      authExpiredNotified: false
    });

    if (!state.lastCheckedAt || wasExpired) {
      await checkAllNotifications({ silentSeed: !state.lastCheckedAt });
    }
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    const settings = await getSettings();
    if (settings.enabled) {
      try {
        await checkAllNotifications({ silentSeed: false });
      } finally {
        await ensureAlarmIfMissing();
      }
    }
  }
});

// 递归提取接口里的消息数组，兼容 list / records / data 等不同包装结构
function extractArray(payload, depth = 0) {
  if (!payload || depth > 5) return null;
  if (Array.isArray(payload)) {
    if (
      payload.length === 0 ||
      (typeof payload[0] === "object" && payload[0] !== null)
    ) {
      return payload;
    }
    return null;
  }
  if (typeof payload === "object") {
    const priorityKeys = ["list", "records", "rows", "items", "data", "result"];
    for (const key of priorityKeys) {
      if (key in payload) {
        const found = extractArray(payload[key], depth + 1);
        if (found) return found;
      }
    }
    for (const key of Object.keys(payload)) {
      if (priorityKeys.includes(key)) continue;
      const found = extractArray(payload[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function normalizeActivityItem(raw) {
  const id = String(raw.msgId ?? raw.id ?? `${raw.createTime || ""}_${raw.characterName || ""}`);
  const t = Number(raw.noticeType ?? 0);
  const actionLabel =
    t === 1 ? "发布了新卡" : t === 2 ? "更新了你收藏的卡" : "有新动态";
  const tagText =
    t === 1 ? "发布新卡" : t === 2 ? "更新收藏" : "动态";
  const actor = raw.creatorNickname || "关注的作者";
  const cardName = raw.characterName || "未命名角色卡";

  return {
    uid: `act_${id}`,
    category: "activity",
    noticeType: t,
    tagText,
    actor,
    cardName,
    content: "",
    title: `${actor} ${actionLabel}`,
    message: `「${cardName}」${raw.createTime ? " · " + raw.createTime : ""}`,
    emailSubject: `[lumeow 动态] ${actor} ${actionLabel}「${cardName}」`,
    emailBody: [
      `板块：动态`,
      `作者：${actor}`,
      `内容：${actionLabel}「${cardName}」`,
      `时间：${raw.createTime || "刚刚"}`,
      `查看地址：${ACTIVITY_PAGE_URL}`
    ].join("\n"),
    createTime: raw.createTime || "",
    coverUrl: raw.coverUrl || "",
    targetUrl: ACTIVITY_PAGE_URL
  };
}

function normalizeInteractItem(raw) {
  const rawId =
    raw.msgId ??
    raw.id ??
    raw.noticeId ??
    raw.commentId ??
    raw.replyId ??
    `${raw.createTime || ""}_${raw.characterName || ""}_${(raw.content || raw.replyMsg || "").slice(0, 16)}`;

  const actor =
    raw.fromUserNickname ||
    raw.senderNickname ||
    raw.userNickname ||
    raw.nickname ||
    raw.creatorNickname ||
    raw.userName ||
    "有用户";

  const cardName = raw.characterName || raw.title || raw.scenarioName || "";
  const replyText =
    raw.content ||
    raw.replyContent ||
    raw.commentContent ||
    raw.replyMsg ||
    raw.msg ||
    "";

  const t = Number(raw.type ?? -1);
  let actionLabel = "与你互动了";
  if (t === 0 || t === 1 || t === 2) {
    actionLabel = cardName ? `在作品「${cardName}」中回复了你` : "回复了你";
  } else if (t === 4 || t === 5) {
    actionLabel = cardName ? `评论了「${cardName}」` : "评论了你的内容";
  } else if (cardName) {
    actionLabel = `在「${cardName}」中发来互动`;
  }

  const shortReply = replyText.length > 80 ? replyText.slice(0, 80) + "..." : replyText;

  return {
    uid: `int_${String(rawId)}`,
    category: "interaction",
    noticeType: t,
    tagText: "互动",
    actor,
    cardName: cardName || "互动消息",
    content: shortReply,
    title: `${actor} ${actionLabel}`,
    message: shortReply
      ? `${shortReply}${raw.createTime ? " · " + raw.createTime : ""}`
      : `${raw.createTime || "刚刚收到一条新互动"}`,
    emailSubject: `[lumeow 互动] ${actor} ${actionLabel}`,
    emailBody: [
      `板块：互动`,
      `用户：${actor}`,
      cardName ? `作品：「${cardName}」` : null,
      replyText ? `内容：${replyText}` : null,
      `时间：${raw.createTime || "刚刚"}`,
      `查看地址：${INTERACT_PAGE_URL}`
    ]
      .filter(Boolean)
      .join("\n"),
    createTime: raw.createTime || "",
    coverUrl: raw.coverUrl || "",
    targetUrl: INTERACT_PAGE_URL
  };
}

async function sendEmail(settings, subject, body) {
  const url = (settings.emailBridgeUrl || "").trim();
  if (!settings.emailEnabled || !url) {
    return { ok: false, skipped: true, message: "未配置邮件发信链接" };
  }

  try {
    const resp = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: (settings.emailSecret || "").trim(),
        subject,
        body
      })
    });
    const text = (await resp.text()).trim();
    if (!resp.ok) {
      return { ok: false, message: `HTTP ${resp.status}` };
    }
    if (text.toLowerCase().includes("forbidden")) {
      return { ok: false, message: "暗号不匹配（Forbidden），请检查 SECRET 是否一致" };
    }
    return { ok: true, message: text || "OK" };
  } catch (err) {
    return { ok: false, message: `邮件发送失败：${err.message || err}` };
  }
}

async function sendWebhook(settings, item) {
  const url = (settings.webhookUrl || "").trim();
  if (!url || settings.webhookType === "none") return;

  try {
    if (settings.webhookType === "discord") {
      const embed = {
        title: item.title,
        description: item.content
          ? `**「${item.cardName}」**\n${item.content}`
          : `**「${item.cardName}」**`,
        url: item.targetUrl,
        color: item.category === "interaction" ? 0x3dd68c : 0x7c5cff,
        footer: { text: `lumeow 提醒 · ${item.createTime || ""}` }
      };
      if (item.coverUrl) {
        embed.thumbnail = { url: item.coverUrl };
      }
      await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ embeds: [embed] })
      });
    } else if (settings.webhookType === "bark") {
      await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          body: item.message,
          url: item.targetUrl,
          group: "lumeow"
        })
      });
    }
  } catch (err) {
    console.warn("Webhook push failed:", err);
  }
}

async function notifyItem(settings, item) {
  const notifId = `lumeow_${item.category}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await chrome.storage.local.set({ [`notif_url_${notifId}`]: item.targetUrl });

  chrome.notifications.create(notifId, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: item.title,
    message: item.message,
    priority: 2
  });

  await Promise.allSettled([
    sendEmail(settings, item.emailSubject, item.emailBody),
    sendWebhook(settings, item)
  ]);
}

async function handleAuthExpired() {
  const state = await chrome.storage.local.get(["authExpiredNotified", "settings"]);
  await chrome.storage.local.set({
    authExpired: true,
    lastError: "登录态已过期，请打开或刷新一次 lumeow 网页即可自动恢复。"
  });
  chrome.action.setBadgeText({ text: "!" });
  chrome.action.setBadgeBackgroundColor({ color: "#e55353" });

  if (!state.authExpiredNotified) {
    await chrome.storage.local.set({ authExpiredNotified: true });
    chrome.notifications.create(`lumeow_auth_expired_${Date.now()}`, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "lumeow 登录态已过期",
      message: "点击打开 lumeow 网页刷新一下，插件会自动恢复提醒。",
      priority: 1
    });
    const settings = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
    await sendEmail(
      settings,
      "[lumeow 提醒] 登录态已过期，需要刷新网页续期",
      `你的 lumeow 登录凭证已过期，插件暂时无法拉取新消息。\n请打开浏览器刷新一次 ${ACTIVITY_PAGE_URL} 即可自动恢复。`
    );
  }
}

async function fetchEndpoint(url, authToken) {
  const resp = await fetchWithTimeout(url, {
    method: "GET",
    headers: {
      Accept: "application/json, text/plain, */*",
      Authorization: authToken
    }
  });
  if (resp.status === 401 || resp.status === 403) {
    return { authExpired: true };
  }
  const json = await resp.json();
  const list = extractArray(json);
  if (!list) {
    const code = json && (json.code ?? json.status);
    if (code === 401 || code === 403 || code === 10001 || code === 10002) {
      return { authExpired: true };
    }
    return { parseError: true };
  }
  return { list };
}

async function checkAllNotifications({ silentSeed = false } = {}) {
  if (checkInProgress) {
    return { ok: false, reason: "busy", message: "正在检查中，请稍候..." };
  }
  checkInProgress = true;

  try {
    const settings = await getSettings();
    const state = await chrome.storage.local.get([
      "authToken",
      "seenUids",
      "unreadCount"
    ]);

    if (!state.authToken) {
      return {
        ok: false,
        reason: "no_token",
        message: "请先打开或刷新一次 lumeow 网页以自动获取登录态。"
      };
    }

    const [actRes, intRes] = await Promise.all([
      fetchEndpoint(ACTIVITY_API_URL, state.authToken),
      fetchEndpoint(INTERACT_API_URL, state.authToken)
    ]);

    if (actRes.authExpired || intRes.authExpired) {
      await handleAuthExpired();
      return {
        ok: false,
        reason: "auth_expired",
        message: "登录态已过期，请刷新一次 lumeow 网页。"
      };
    }

    const actItems = (actRes.list || []).map(normalizeActivityItem);
    const intItems = (intRes.list || []).map(normalizeInteractItem);
    const combined = [...actItems, ...intItems];

    const prevSeen = Array.isArray(state.seenUids) ? state.seenUids : [];
    const seenSet = new Set(prevSeen.map(String));
    const isFirstSeed = prevSeen.length === 0 || silentSeed;

    const newMatches = [];
    for (const item of combined) {
      if (seenSet.has(item.uid)) continue;
      seenSet.add(item.uid);

      if (!isFirstSeed) {
        let shouldNotify = false;
        if (item.category === "interaction" && settings.notifyInteraction) {
          shouldNotify = true;
        } else if (item.category === "activity") {
          if (item.noticeType === 1 && settings.notifyNewCard) shouldNotify = true;
          if (item.noticeType === 2 && settings.notifyFavUpdate) shouldNotify = true;
        }
        if (shouldNotify) {
          newMatches.push(item);
        }
      }
    }

    // 单次最多推 5 条，防止积压消息刷屏
    const toPush = newMatches.slice(0, 5).reverse();
    for (const item of toPush) {
      await notifyItem(settings, item);
    }

    let nextUnread = Number(state.unreadCount) || 0;
    if (toPush.length > 0) {
      nextUnread += toPush.length;
      chrome.action.setBadgeText({
        text: String(nextUnread > 99 ? "99+" : nextUnread)
      });
      chrome.action.setBadgeBackgroundColor({ color: "#7c5cff" });
    }

    const mergedSeen = Array.from(seenSet).slice(-400);
    const latestItems = combined
      .sort((a, b) => (b.createTime || "").localeCompare(a.createTime || ""))
      .slice(0, 10);

    await chrome.storage.local.set({
      seenUids: mergedSeen,
      latestItems,
      unreadCount: nextUnread,
      lastCheckedAt: Date.now(),
      lastError: "",
      authExpired: false
    });

    return {
      ok: true,
      newCount: toPush.length,
      actCount: actItems.length,
      intCount: intItems.length,
      isFirstSeed
    };
  } catch (err) {
    const msg = `网络请求失败：${err.message || err}`;
    await chrome.storage.local.set({
      lastError: msg,
      lastCheckedAt: Date.now()
    });
    return { ok: false, reason: "network_error", message: msg };
  } finally {
    checkInProgress = false;
  }
}

chrome.notifications.onClicked.addListener(async (notificationId) => {
  chrome.notifications.clear(notificationId);
  const key = `notif_url_${notificationId}`;
  const data = await chrome.storage.local.get(key);
  const url = data[key] || ACTIVITY_PAGE_URL;
  await chrome.storage.local.remove(key);
  await chrome.storage.local.set({ unreadCount: 0 });
  chrome.action.setBadgeText({ text: "" });
  chrome.tabs.create({ url });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message.type === "CHECK_NOW") {
      await ensureAlarmIfMissing();
      const res = await checkAllNotifications({ silentSeed: false });
      sendResponse(res);
    } else if (message.type === "UPDATE_SETTINGS") {
      const current = await getSettings();
      const next = { ...current, ...(message.settings || {}) };
      await chrome.storage.local.set({ settings: next });
      await ensureAlarm();
      sendResponse({ ok: true, settings: next });
    } else if (message.type === "CLEAR_BADGE") {
      await ensureAlarmIfMissing();
      await chrome.storage.local.set({ unreadCount: 0 });
      const state = await chrome.storage.local.get("authExpired");
      if (!state.authExpired) {
        chrome.action.setBadgeText({ text: "" });
      }
      sendResponse({ ok: true });
    } else if (message.type === "TEST_NOTIFY") {
      const settings = await getSettings();
      const nowStr = new Date().toLocaleString("zh-CN", { hour12: false });
      const sample = {
        uid: "test",
        category: "activity",
        title: "lumeow 测试提醒",
        message: `互动与动态监控已就绪 · ${nowStr}`,
        emailSubject: "[lumeow 测试] 邮件提醒配置成功",
        emailBody: `如果你收到了这封邮件，说明 lumeow 互动与动态提醒插件已经成功连通你的邮箱。\n测试时间：${nowStr}`,
        cardName: "测试消息",
        content: "",
        createTime: nowStr,
        targetUrl: ACTIVITY_PAGE_URL
      };

      chrome.notifications.create(`lumeow_test_${Date.now()}`, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: sample.title,
        message: sample.message,
        priority: 2
      });

      const emailRes = await sendEmail(settings, sample.emailSubject, sample.emailBody);
      await sendWebhook(settings, sample);
      sendResponse({ ok: true, emailRes });
    }
  })();
  return true;
});
