# my-tui

프로젝트 폴더를 등록하고, 터미널에서 검색과 방향키로 프로젝트를 선택해 현재 zsh 경로를 이동하는 macOS용 TUI입니다. 등록한 폴더 자체만 프로젝트로 사용하며 하위 폴더는 탐색하지 않습니다.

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

멀티 선택 폴더 탐색기를 열어 프로젝트를 등록합니다. 기존 프로젝트의 공통 상위 폴더에서 시작하며, 등록된 프로젝트가 없으면 현재 경로에서 시작합니다.

```sh
my-tui projects add
```

탐색기 키:

- `↑`/`↓`: 목록 이동
- `Space`: 프로젝트 선택 또는 선택 해제
- `Enter`: 선택한 폴더로 이동
- `Left`: 상위 폴더로 이동
- `Tab`: 폴더 탐색과 전체 선택 목록 전환
- `Ctrl+S`: 선택 결과 저장
- `Esc`: 변경 없이 취소

기존 프로젝트는 선택된 상태로 표시됩니다. 선택을 해제하고 저장하면 제거 개수를 확인한 뒤 `y`를 눌러야 설정에서 삭제됩니다. 선택한 폴더 자체만 프로젝트가 되며 하위 폴더는 자동 등록되지 않습니다.

경로를 직접 지정하는 단일 등록 방식도 계속 지원합니다.

```sh
my-tui projects add ~/Documents/workspace/reactnative/app-factory --label app-factory
```

등록된 프로젝트를 확인하거나 제거합니다.

```sh
my-tui projects list
my-tui projects remove ~/Documents/workspace/reactnative/dailydo
```

이전 `my-tui roots add|remove|list` 명령도 호환되지만 deprecation 경고를 출력합니다.

프로젝트 선택기를 엽니다.

```sh
pj
```

목록에는 프로젝트 라벨만 표시하고, 현재 선택한 프로젝트의 전체 경로는 하단 `Path` 줄에 표시합니다. 문자를 입력하면 프로젝트명과 전체 경로를 검색합니다. `↑`/`↓`로 이동하고 `Enter`로 선택합니다. `Esc`는 취소하고 `Ctrl+C`는 중단합니다.

## 설정 파일

기본 경로는 `~/.config/my-tui/config.json`입니다. `XDG_CONFIG_HOME`이 설정되어 있으면 해당 디렉터리를 사용합니다. 기존 v1 `roots` 설정은 각 경로 자체를 프로젝트 하나로 읽으며, 다음 설정 변경 시 v2 `projects` 형식으로 저장합니다.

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
