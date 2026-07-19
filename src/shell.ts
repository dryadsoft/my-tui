export function renderZshInit(): string {
  return `pj() {
  local target
  target="$(command my-tui select)"
  local exit_code=$?

  if (( exit_code != 0 )); then
    return $exit_code
  fi

  if [[ -n "$target" ]]; then
    builtin cd -- "$target"
  fi

  return 0
}`;
}
