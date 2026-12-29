# Stablecoin Desk daily checks

Use Node 22 or newer. Run `node --test run.test.mjs` offline first. This client is for a paid [Stablecoin Desk](https://www.noshashi.app/marketplace/#stablecoin-plans) key. It reads payments and cannot move funds.

1. Use a private working directory outside the repository on an encrypted volume. Inject NOSHASHI_DESK_KEY from your job's secret store. Never provide a seed phrase.
2. Export a fresh JSON file per batch, using one asset (rlusd or usdc) and 1–25 validated transaction hashes. Provide the **approved** decimal amount and destination for each payment. Include the numeric tag when required. Omission leaves it unchecked. Replace both placeholders below.

```json
{"asset":"rlusd","payments":[{"hash":"REPLACE_WITH_64_HEX","amount":"100.00","destination":"REPLACE_WITH_CLASSIC_ADDRESS","tag":0}]}
```

3. Run `node /absolute/path/run.mjs --batch today.json`. This sends the selected fields and row numbers to NOSHASHI. Keep names and internal references out. The JSON response and one-based exception rows are saved under desk-history. Protect and delete local records according to your retention policy.
4. Schedule this after your daily export. On Linux, an example crontab for a service account with its key supplied separately is below. Replace paths and configure your job monitor to alert on nonzero exits and missed runs.

```
15 18 * * * cd /private/ops && /usr/bin/node /opt/desk/run.mjs --batch "$(date +\%F).json"
0 9 * * 1 cd /private/ops && /usr/bin/node /opt/desk/run.mjs --days 7
0 9 1 * * cd /private/ops && /usr/bin/node /opt/desk/run.mjs --days 30
```

Exit 2 means review the saved rows immediately. Exit 1 means the job failed and the batch remains unresolved. Exit 0 means the submitted rows matched the API checks. Do not infer recipient account credit or release funds automatically. The receipt is stored without independent verification. Rolling summaries count checks, including retries, and exclude failed runs. They are not accounting statements. Deduplicate across files upstream. A 30-day window is not a calendar month.
