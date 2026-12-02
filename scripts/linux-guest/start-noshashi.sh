#!/bin/sh
hsetroot -solid "#101011" -center /usr/local/share/noshashi/emblem.png
(
  cd /opt/noshashi-apps || exit 1
  tce-load -i ./oniguruma.tcz ./jq.tcz ./ncursesw.tcz ./readline.tcz ./sqlite3.tcz ./sqlite3-bin.tcz
) >/tmp/noshashi-apps.log 2>&1
wbar.sh >/dev/null 2>&1
aterm -title 'NOSHASHI | Ledger Desk' -geometry 90x25+54+46 \
  -fg '#eeeeee' -bg '#151515' -e /usr/local/bin/noshashi shell &
