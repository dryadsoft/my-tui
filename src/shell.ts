export function renderShellInit(): string {
  return `pj() {
  case "\${1-}" in
    add|list|remove)
      command my-tui projects "$@"
      return $?
      ;;
  esac

  local target
  target="$(command my-tui select "$@")" || return $?
  if [[ -n "$target" ]]; then
    builtin cd -- "$target" || return $?
    command my-tui _visit "$target" || return 0
  fi
  return 0
}`;
}
