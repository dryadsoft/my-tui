export function renderShellInit(): string {
  return `pj() {
  case "\${1-}" in
    add|scan|list|remove|init|--help|-h|--version|-v)
      command pj "$@"
      return $?
      ;;
  esac

  local target
  target="$(command pj "$@")" || return $?
  if [[ -n "$target" ]]; then
    builtin cd -- "$target" || return $?
    command pj _visit "$target" || return 0
  fi
  return 0
}`;
}
