# my-tui

프로젝트 루트를 등록하고, 터미널에서 검색과 방향키로 프로젝트를 선택해 현재 zsh 경로를 이동하는 macOS용 TUI입니다.

## 요구 사항

- macOS와 zsh
- Node.js 22 이상
- iTerm2 또는 ANSI TTY 터미널

## 설치

```sh
npm install
npm run build
npm link
```

`~/.zshrc`에 다음 줄을 추가합니다.

```sh
eval "$(my-tui init zsh)"
```

현재 셸에 설정을 적용합니다.

```sh
source ~/.zshrc
```

## 사용법

프로젝트들이 바로 아래에 있는 루트를 등록합니다. 여러 루트를 등록할 수 있습니다.

```sh
my-tui roots add ~/Documents/workspace/reactnative --label reactnative
my-tui roots add ~/Documents/workspace/server --label server
```

등록된 루트를 확인하거나 제거합니다.

```sh
my-tui roots list
my-tui roots remove ~/Documents/workspace/server
```

프로젝트 선택기를 엽니다.

```sh
pj
```

문자를 입력하면 프로젝트명과 전체 경로를 검색합니다. `↑`/`↓`로 이동하고 `Enter`로 선택합니다. `Esc`는 취소하고 `Ctrl+C`는 중단합니다.

## 설정 파일

기본 경로는 `~/.config/my-tui/config.json`입니다. `XDG_CONFIG_HOME`이 설정되어 있으면 해당 디렉터리를 사용합니다. 설정은 CLI 명령으로 관리하는 것을 권장합니다.

## 개발 명령

```sh
npm run typecheck
npm test
npm run build
npm run check
```

## 제거

```sh
npm unlink --global my-tui
```

그다음 `~/.zshrc`에서 `eval "$(my-tui init zsh)"` 줄을 제거합니다.
