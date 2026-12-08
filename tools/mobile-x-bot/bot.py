"""Private Telegram approval bot for @theNoshashi. Run one long-polling process."""
import base64
import json
import os
import sqlite3
import time
from pathlib import Path


TARGET = "theNoshashi"
EXAMPLE = [
    "A customer says their XRP deposit is missing. The XRP Ledger shows a successful payment. What would you check first: the amount, the destination address, or the destination tag? #XRPL",
    "Example: a customer expects 250 XRP with destination tag 4821. The ledger shows 250 XRP reached the right address with tag 4827. One digit gives the reviewer a lead. The exchange can check its own records to see whether the customer was credited.",
    "We’re building NOSHASHI to help teams compare deposit instructions with what the XRP Ledger actually recorded. Try the read-only beta: https://www.noshashi.app/\n\nIf you handle XRP deposits, what else would you want on that review screen?",
]
HELP = ("Send a post, or separate thread entries with a line containing ---. "
        "Send a photo with the text as its caption to attach it to the first post. "
        "For the XRP example, send /example as text or as a photo caption. "
        "An example photo goes on post 2. Review the preview, then reply /publish followed by its number. "
        "Use /status NUMBER to check progress.")

def open_db(path):
    db = sqlite3.connect(path, isolation_level=None)
    db.execute("CREATE TABLE IF NOT EXISTS drafts (id INTEGER PRIMARY KEY, posts TEXT, photo TEXT, slot INTEGER, state TEXT, ids TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS cursor (id INTEGER PRIMARY KEY CHECK(id=1), next INTEGER)")
    return db

def telegram(method, **payload):
    import requests
    url = "https://api.telegram.org/bot" + os.environ["TELEGRAM_BOT_TOKEN"] + "/" + method
    response = requests.post(url, json=payload, timeout=50)
    response.raise_for_status()
    return response.json()["result"]

def send(owner, text):
    telegram("sendMessage", chat_id=owner, text=text)

def publish(db, number, x):
    row = db.execute("SELECT posts,photo,slot,state FROM drafts WHERE id=?", (number,)).fetchone()
    if not row or row[3] != "ready":
        return "Draft unavailable or already processed. Check /status " + str(number)
    if x("GET", "users/me")["data"]["username"].casefold() != TARGET.casefold():
        return "Connected X account does not match @theNoshashi."
    if db.execute("UPDATE drafts SET state='publishing' WHERE id=? AND state='ready'", (number,)).rowcount != 1:
        return "This draft is already being handled."
    posts, photo, slot, _ = row
    ids = []
    try:
        media = None
        if photo:
            import requests
            info = telegram("getFile", file_id=photo)
            if info.get("file_size", 0) > 5_000_000:
                raise ValueError("Oversized photo")
            file_url = "https://api.telegram.org/file/bot" + os.environ["TELEGRAM_BOT_TOKEN"] + "/" + info["file_path"]
            response = requests.get(file_url, timeout=30)
            response.raise_for_status()
            if len(response.content) > 5_000_000:
                raise ValueError("Oversized photo")
            media = x("POST", "media/upload", {"media": base64.b64encode(response.content).decode(), "media_category": "tweet_image"})["data"]["id"]
        for index, text in enumerate(json.loads(posts)):
            body = {"text": text}
            if index == slot and media:
                body["media"] = {"media_ids": [media]}
            if ids:
                body["reply"] = {"in_reply_to_tweet_id": ids[-1]}
            ids.append(x("POST", "tweets", body)["data"]["id"])
            db.execute("UPDATE drafts SET ids=? WHERE id=?", (json.dumps(ids), number))
        db.execute("UPDATE drafts SET state='published' WHERE id=?", (number,))
        return "Published: https://x.com/" + TARGET + "/status/" + ids[0]
    except Exception:
        db.execute("UPDATE drafts SET state='check timeline' WHERE id=?", (number,))
        return "Stopped. Check the X timeline and /status " + str(number) + " before creating another draft."

def handle(db, update, owner, x):
    msg = update.get("message", {})
    if msg.get("chat", {}).get("type") != "private" or msg.get("from", {}).get("id") != owner or msg["chat"]["id"] != owner:
        return
    text = (msg.get("caption") or msg.get("text") or "").strip()
    command, _, arg = text.partition(" ")
    if command in ("/publish", "/status") and arg.isascii() and arg.isdigit() and len(arg) < 16:
        number = int(arg)
        if command == "/publish":
            send(owner, publish(db, number, x))
        else:
            row = db.execute("SELECT state,ids FROM drafts WHERE id=?", (number,)).fetchone()
            send(owner, (row[0] + "\n" + "\n".join("https://x.com/" + TARGET + "/status/" + i for i in json.loads(row[1]))) if row else "Unknown draft.")
        return
    if not text or (text.startswith("/") and text != "/example"):
        send(owner, HELP)
        return
    posts = EXAMPLE if text == "/example" else [p.strip() for p in text.split("\n---\n")]
    if any(not p for p in posts) or len(posts) > 12 or len("\n".join(posts)) > 3200:
        send(owner, "Use 1–12 nonempty entries and keep the combined draft under 3200 characters.")
        return
    photo = msg.get("photo", [{}])[-1].get("file_id")
    slot = 1 if text == "/example" else 0
    number = update["update_id"]
    db.execute("INSERT OR IGNORE INTO drafts VALUES(?,?,?,?,'ready','[]')", (number, json.dumps(posts), photo, slot))
    if photo:
        telegram("sendPhoto", chat_id=owner, photo=photo, caption=f"Draft {number}: photo for post {slot+1}")
    preview = "\n\n".join(f"{i}. {p}" for i,p in enumerate(posts,1))
    send(owner, f"Preview for @{TARGET}\n\n{preview}\n\nTo publish this exact draft: /publish {number}")

def main():
    import requests
    from requests_oauthlib import OAuth1
    owner = int(os.environ["TELEGRAM_OWNER_ID"])
    auth = OAuth1(*(os.environ[key] for key in ("X_API_KEY","X_API_SECRET","X_ACCESS_TOKEN","X_ACCESS_TOKEN_SECRET")))
    os.environ["TELEGRAM_BOT_TOKEN"]
    db = open_db(Path(os.environ.get("BOT_DB", "publisher.sqlite3")))
    def x(method, path, body=None):
        response = requests.request(method, "https://api.x.com/2/" + path, auth=auth, json=body, timeout=30)
        response.raise_for_status()
        return response.json()
    while True:
        cursor = db.execute("SELECT next FROM cursor WHERE id=1").fetchone()
        try:
            updates = telegram("getUpdates", offset=cursor[0] if cursor else 0, timeout=25, allowed_updates=["message"])
            for update in updates:
                handle(db, update, owner, x)
                db.execute("INSERT OR REPLACE INTO cursor VALUES(1,?)", (update["update_id"]+1,))
        except Exception as error:
            # Do not log request URLs; Telegram embeds the bot token in the URL.
            print("Bot request failed:", type(error).__name__, flush=True)
            time.sleep(10)

if __name__ == "__main__":
    main()
