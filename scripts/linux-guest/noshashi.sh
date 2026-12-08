#!/bin/sh
set -eu

reports=/usr/local/share/noshashi
case "${1:-help}" in
  shell)
    printf '\n  NOSHASHI / LEDGER DESK\n  Linux terminal · offline payment evidence lab\n\n'
    printf '  noshashi demo     Run the 1,000 due / 800 delivered example\n'
    printf '  noshashi cases    List bundled settlement evidence cases\n'
    printf '  noshashi help     Show commands and API documentation\n\n'
    PS1='noshashi:~$ '
    export PS1
    exec /bin/sh -i
    ;;
  demo) cat "$reports/demo.txt" ;;
  cases) cat "$reports/cases.txt" ;;
  report)
    case "${2:-}" in
      demo|baseline|short-delivery|tag-mismatch|unavailable|reused-payment)
        cat "$reports/$2.json"
        ;;
      *) printf 'Choose a case with noshashi cases.\n' >&2; exit 2 ;;
    esac
    ;;
  tools)
    for tool in sqlite3 jq vi; do
      if command -v "$tool" >/dev/null; then printf "%s — ready\n" "$tool";
      else printf "%s — unavailable\n" "$tool"; fi
    done
    ;;
  help|--help|-h)
    printf '%s\n' 'noshashi demo          Run the synthetic repayment example' \
      'noshashi cases         List bundled evaluation cases' \
      'noshashi report CASE   Print a bundled report as JSON' \
      'noshashi tools         Check installed Linux tools' \
      'Live API documentation: https://www.noshashi.app/docs/api/'
    ;;
  *) printf 'Unknown command. Run noshashi help.\n' >&2; exit 2 ;;
esac
