# NOSHASHI mobile publishing bot
Use a private Telegram conversation from your phone to preview and approve X posts. Run one bot process on a persistent host with Python 3.10+ and writable SQLite storage. The computer running the bot must stay online. Thursday ChatGPT drafts can be pasted into Telegram.

1. Create a Telegram bot in the official @BotFather chat. Set TELEGRAM_BOT_TOKEN and your numeric TELEGRAM_OWNER_ID in the host's secret settings. To identify your ID, send your new bot a private message and inspect message.from.id using the Bot API getUpdates privately before starting the process.
2. In the X Developer Console configure a read/write app, then issue OAuth 1.0a user credentials for @theNoshashi. Set X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN and X_ACCESS_TOKEN_SECRET on the host. X applies its own access and usage charges. Keep secrets out of chat and source control.
3. In this folder install dependencies with python3 -m pip install -r requirements.txt in a virtual environment. Set BOT_DB to a private persistent path and run python3 bot.py. Use a dedicated bot with no existing webhook.
4. Open the bot in Telegram and send /start. Send the destination-tag illustration as a **photo with /example as its caption** for the prewritten three-post thread. The photo appears on post two. For custom threads, separate each post with a line containing three hyphens. A photo on a custom draft attaches to the first post.
5. Read the preview, then send its exact /publish command. To edit, submit a fresh draft and approve the new number. Successful publication returns a link. If the service restarts during a publish, check /status NUMBER and the X timeline before submitting the remaining posts as a new draft. The bot does not retry uncertain writes.

Run python3 -m unittest in this folder for offline checks. No external services are contacted by the tests.
