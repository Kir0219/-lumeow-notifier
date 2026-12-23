import json
import os
import urllib.error
import urllib.request
from pathlib import Path

ACTIVITY_API_URL = "https://api.lumao.world/lm/api/notice/activity/list?pageSize=20"
INTERACT_API_URL = "https://api.lumao.world/lm/api/notice/comment/list?pageNo=1&pageSize=20"
ACTIVITY_PAGE_URL = "https://www.lumao.world/notification?tab=activity"
INTERACT_PAGE_URL = "https://www.lumao.world/notification"

STATE_FILE = Path("seen_uids.json")
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)


def env_bool(name: str, default: bool = True) -> bool:
    val = os.environ.get(name, "").strip().lower()
    if not val:
        return default
    return val in ("1", "true", "yes", "on")


def load_state() -> dict:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {"seen_uids": [], "auth_expired_notified": False}


def save_state(state: dict) -> None:
    STATE_FILE.write_text(
        json.dumps(state, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def post_json(url: str, payload: dict, content_type: str = "application/json") -> tuple[bool, str]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": content_type, "User-Agent": USER_AGENT},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            text = resp.read().decode("utf-8", errors="ignore").strip()
            return True, text
    except Exception as exc:
        return False, str(exc)


def push_all(subject: str, body: str, target_url: str, cover_url: str = "", category: str = "activity") -> None:
    bridge_url = os.environ.get("EMAIL_BRIDGE_URL", "").strip()
    email_secret = os.environ.get("EMAIL_SECRET", "").strip()
    discord_url = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
    bark_url = os.environ.get("BARK_URL", "").strip()

    if bridge_url:
        ok, msg = post_json(
            bridge_url,
            {"secret": email_secret, "subject": subject, "body": body},
            content_type="text/plain;charset=utf-8",
        )
        if not ok or "forbidden" in msg.lower():
            print(f"[ERROR] 邮件推送失败：{msg}")
        else:
            print(f"[OK] 邮件已发送：{subject}")

    if discord_url:
        embed = {
            "title": subject,
            "description": body,
            "url": target_url,
            "color": 0x3DD68C if category == "interaction" else 0x7C5CFF,
        }
        if cover_url:
            embed["thumbnail"] = {"url": cover_url}
        ok, msg = post_json(discord_url, {"embeds": [embed]})
        print(f"[{'OK' if ok else 'ERROR'}] Discord 推送：{msg or 'sent'}")

    if bark_url:
        ok, msg = post_json(
            bark_url,
            {"title": subject, "body": body, "url": target_url, "group": "lumeow"},
        )
        print(f"[{'OK' if ok else 'ERROR'}] Bark 推送：{msg or 'sent'}")

    if not any((bridge_url, discord_url, bark_url)):
        print(f"[WARN] 未配置任何推送渠道，仅在日志输出：{subject}")


def extract_array(payload, depth: int = 0):
    if payload is None or depth > 5:
        return None
    if isinstance(payload, list):
        if len(payload) == 0 or isinstance(payload[0], dict):
            return payload
        return None
    if isinstance(payload, dict):
        priority_keys = ("list", "records", "rows", "items", "data", "result")
        for key in priority_keys:
            if key in payload:
                found = extract_array(payload[key], depth + 1)
                if found is not None:
                    return found
        for key, val in payload.items():
            if key in priority_keys:
                continue
            found = extract_array(val, depth + 1)
            if found is not None:
                return found
    return None


def fetch_endpoint(url: str, auth_token: str) -> dict:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json, text/plain, */*",
            "Authorization": auth_token,
            "Origin": "https://www.lumao.world",
            "Referer": "https://www.lumao.world/",
            "User-Agent": USER_AGENT,
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        if err.code in (401, 403):
            return {"auth_expired": True}
        raise

    items = extract_array(data)
    if items is None:
        code = data.get("code", data.get("status")) if isinstance(data, dict) else None
        if code in (401, 403, 10001, 10002):
            return {"auth_expired": True}
        return {"parse_error": True}
    return {"list": items}


def normalize_activity(raw: dict) -> dict:
    raw_id = raw.get("msgId") or raw.get("id") or f"{raw.get('createTime', '')}_{raw.get('characterName', '')}"
    t = int(raw.get("noticeType") or 0)
    action = "发布了新卡" if t == 1 else ("更新了你收藏的卡" if t == 2 else "有新动态")
    actor = raw.get("creatorNickname") or "关注的作者"
    card = raw.get("characterName") or "未命名角色卡"
    ctime = raw.get("createTime") or "刚刚"
    return {
        "uid": f"act_{raw_id}",
        "category": "activity",
        "notice_type": t,
        "subject": f"[lumeow 动态] {actor} {action}「{card}」",
        "body": "\n".join([
            "板块：动态",
            f"作者：{actor}",
            f"内容：{action}「{card}」",
            f"时间：{ctime}",
            f"查看地址：{ACTIVITY_PAGE_URL}",
        ]),
        "target_url": ACTIVITY_PAGE_URL,
        "cover_url": raw.get("coverUrl") or "",
    }


def normalize_interaction(raw: dict) -> dict:
    reply_text = (
        raw.get("content")
        or raw.get("replyContent")
        or raw.get("commentContent")
        or raw.get("replyMsg")
        or raw.get("msg")
        or ""
    )
    raw_id = (
        raw.get("msgId")
        or raw.get("id")
        or raw.get("noticeId")
        or raw.get("commentId")
        or raw.get("replyId")
        or f"{raw.get('createTime', '')}_{raw.get('characterName', '')}_{reply_text[:16]}"
    )
    actor = (
        raw.get("fromUserNickname")
        or raw.get("senderNickname")
        or raw.get("userNickname")
        or raw.get("nickname")
        or raw.get("creatorNickname")
        or raw.get("userName")
        or "有用户"
    )
    card = raw.get("characterName") or raw.get("title") or raw.get("scenarioName") or ""
    t = int(raw.get("type") if raw.get("type") is not None else -1)
    if t in (0, 1, 2):
        action = f"在作品「{card}」中回复了你" if card else "回复了你"
    elif t in (4, 5):
        action = f"评论了「{card}」" if card else "评论了你的内容"
    else:
        action = f"在「{card}」中发来互动" if card else "与你互动了"

    ctime = raw.get("createTime") or "刚刚"
    lines = ["板块：互动", f"用户：{actor}"]
    if card:
        lines.append(f"作品：「{card}」")
    if reply_text:
        lines.append(f"内容：{reply_text}")
    lines.extend([f"时间：{ctime}", f"查看地址：{INTERACT_PAGE_URL}"])

    return {
        "uid": f"int_{raw_id}",
        "category": "interaction",
        "notice_type": t,
        "subject": f"[lumeow 互动] {actor} {action}",
        "body": "\n".join(lines),
        "target_url": INTERACT_PAGE_URL,
        "cover_url": raw.get("coverUrl") or "",
    }


def main():
    auth_token = os.environ.get("LUMAO_AUTH", "").strip()
    if not auth_token:
        print("[SKIP] 未配置 LUMAO_AUTH Secret，跳过本次运行。请参考 README 完成配置。")
        return

    notify_new_card = env_bool("NOTIFY_NEW_CARD", True)
    notify_fav_update = env_bool("NOTIFY_FAV_UPDATE", True)
    notify_interaction = env_bool("NOTIFY_INTERACTION", True)

    state = load_state()
    seen_list = list(state.get("seen_uids", []))
    seen_set = set(str(x) for x in seen_list)
    is_first_run = len(seen_list) == 0

    act_res = fetch_endpoint(ACTIVITY_API_URL, auth_token)
    int_res = fetch_endpoint(INTERACT_API_URL, auth_token)

    if act_res.get("auth_expired") or int_res.get("auth_expired"):
        print("[WARN] 登录态已过期。")
        if not state.get("auth_expired_notified"):
            push_all(
                "[lumeow 提醒] 云端登录态已过期，请更新 LUMAO_AUTH",
                (
                    "GitHub Actions 检测到你的 lumeow 登录凭证已过期，暂时无法继续抓取。\n"
                    "请在浏览器刷新 lumao.world，按 F12 复制新的 Authorization 请求头，"
                    "更新到 GitHub 仓库的 Settings -> Secrets -> Actions -> LUMAO_AUTH 即可恢复。"
                ),
                ACTIVITY_PAGE_URL,
            )
            state["auth_expired_notified"] = True
            save_state(state)
        return

    state["auth_expired_notified"] = False

    act_items = [normalize_activity(x) for x in act_res.get("list", []) if isinstance(x, dict)]
    int_items = [normalize_interaction(x) for x in int_res.get("list", []) if isinstance(x, dict)]
    all_items = act_items + int_items

    new_items = []
    for item in all_items:
        uid = item["uid"]
        if uid in seen_set:
            continue
        seen_set.add(uid)
        seen_list.append(uid)
        if not is_first_run:
            should_push = False
            if item["category"] == "interaction" and notify_interaction:
                should_push = True
            elif item["category"] == "activity":
                if item["notice_type"] == 1 and notify_new_card:
                    should_push = True
                elif item["notice_type"] == 2 and notify_fav_update:
                    should_push = True
            if should_push:
                new_items.append(item)

    if is_first_run:
        print(f"[INIT] 首次运行，已静默记录 {len(act_items)} 条动态和 {len(int_items)} 条互动。")
    elif new_items:
        print(f"[NEW] 发现 {len(new_items)} 条新消息，开始推送...")
        for item in reversed(new_items[:5]):
            push_all(
                item["subject"],
                item["body"],
                item["target_url"],
                item["cover_url"],
                item["category"],
            )
    else:
        print(f"[OK] 检查完成（动态 {len(act_items)} / 互动 {len(int_items)}），暂无新消息。")

    state["seen_uids"] = seen_list[-400:]
    save_state(state)


if __name__ == "__main__":
    main()
