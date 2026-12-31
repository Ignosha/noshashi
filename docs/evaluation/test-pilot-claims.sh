#!/usr/bin/env bash
# Linux scratch runner. Never take a database URL or inherit libpq settings.
set -euo pipefail
if [[ ${1:-} != --clean ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" bash "$0" --clean
fi
umask 077
bin="$PWD/node_modules/@embedded-postgres/linux-x64/native/bin"
if [[ ! -x "$bin/initdb" ]]; then bin=$(pg_config --bindir); fi
work=$(mktemp -d /tmp/pilot-claims.XXXXXXXX)
data="$work/db"
cleanup() {
  if [[ -f "$data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$data" -m immediate -w stop || exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
"$bin/initdb" -D "$data" -U scratch_owner --auth-local=trust --auth-host=reject --no-locale >/dev/null
"$bin/pg_ctl" -D "$data" -l "$work/log" -o "-h '' -k $work -p 56439" -w start || { cat "$work/log"; exit 1; }
export NOSHASHI_CLAIMS_SOCKET="$work"
node --input-type=module <<'JS'
import pg from "pg";
import {readFileSync} from "node:fs";
const client = new pg.Client({host:process.env.NOSHASHI_CLAIMS_SOCKET, port:56439,
  database:"postgres", user:"scratch_owner"});
await client.connect();
try {
  await client.query(readFileSync("docs/evaluation/pilot-claims.sql", "utf8"));
  await client.query("CREATE ROLE pilot_a LOGIN IN ROLE pilot_recorder; CREATE ROLE pilot_b LOGIN IN ROLE pilot_recorder");
} finally {
  await client.end();
}
JS
NOSHASHI_SCRATCH_CLAIMS=1 node --test --test-reporter=tap --test-name-pattern='two independent writers|case review binds' scripts/pilot-delivery.test.mjs | tee "$work/result"
grep -qx '# pass 2' "$work/result"
