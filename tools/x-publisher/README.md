# NOSHASHI X Publisher

Desktop Chrome extension for @theNoshashi. Unzip the folder, open chrome://extensions, enable Developer mode, choose Load unpacked and select the folder containing manifest.json. Click the extension in the toolbar.

## Post with the X composer

Write or edit a draft and select **Review in X**. Check the account shown in X, attach any photo there, and press Post when ready. This path uses your normal X login and requires no API credentials. Draft text stays in this browser profile until edited or cleared.

## Publish text directly

Set up a public client (Native App) with user authentication and read/write access in the X Developer Console. In the extension, expand Connect for direct text publishing. Register the exact callback shown, paste the public OAuth 2.0 client ID, then connect as @theNoshashi. X may require developer credits. Never enter a client secret. The extension checks the handle and keeps the access token in memory until the tab closes or you reconnect. Review the exact post in the confirmation dialog. A successful post returns its X link.

On iPhone use X’s composer directly. This package installs in desktop Chrome.