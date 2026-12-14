# my-tui

프로젝트 폴더를 등록하고 `pj`로 검색해 현재 터미널에서 해당 폴더로 이동하는 TUI입니다. 선택한 폴더마다 프로젝트 하나가 등록됩니다.

## AI로 설치하기 (권장)

터미널에서 명령을 실행할 수 있는 AI에 아래 요청을 복사해 보내세요.

```text
아래 README의 AI 설치 절차를 따라 이 컴퓨터에 my-tui를 설치해 줘.
https://github.com/dryadsoft/my-tui/blob/main/README.md

내가 쓰는 Bash 또는 zsh에 pj를 설정하고, 새 대화형 셸에서
임시 프로젝트를 등록해 pj 검색으로 실제 폴더가 바뀌는지 확인해 줘.
기존 프로젝트 목록과 방문 기록은 그대로 두고, 설치 결과와 첫 사용법을 알려 줘.
```

## AI로 업데이트하기 (권장)

이미 설치했다면 아래 요청만 복사해 터미널을 사용할 수 있는 AI에 보내세요.

```text
아래 README의 AI 업데이트 절차를 따라 이 컴퓨터의 my-tui를 최신 상태로 업데이트해 줘.
https://github.com/dryadsoft/my-tui/blob/main/README.md

지금 쓰는 설치 경로와 셸을 확인하고, 실행 명령이 my-tui인 이전 설치라면 pj로 전환해 줘.
프로젝트 목록과 방문 기록을 보존하고, 새 대화형 셸에서 실제 폴더 이동까지 확인해 줘.
업데이트 전후 커밋 해시와 확인 결과를 알려 줘.
```

<details>
<summary>AI 설치 절차</summary>

1. Linux 또는 macOS인지, 사용자가 터미널에서 실제로 쓰는 셸이 Bash인지 zsh인지 확인합니다. `node --version`, `npm --version`, `git --version`으로 요구 사항을 확인합니다. Node.js는 22.12 이상이 필요합니다. 누락된 도구는 기존 버전 관리 도구나 운영체제의 패키지 관리자로 설치하고 버전을 다시 확인합니다.
2. 저장소가 없으면 아래 직접 설치 절차에 따라 복제합니다. 이미 있다면 원격 URL과 작업 상태를 확인합니다. 같은 저장소이며 변경 사항이 없으면 재사용하고 필요할 때만 `git pull --ff-only`로 갱신합니다. 수정 중인 체크아웃은 보존하고 필요하면 다른 경로에 새로 클론합니다. 아래 직접 설치 절차대로 `npm ci`, `npm run build`, `npm link`를 실행합니다.
3. 사용자의 대화형 셸 설정에서 기존 초기화 줄을 아래 표에 맞게 교체하거나 새 초기화 줄을 한 번만 등록합니다. 해당 셸에서 이미 쓰는 별도의 `pj` 명령, 함수 또는 별칭이 있으면 보존하고 충돌을 알립니다.
4. 새 대화형 셸을 열어 `type pj`로 함수가 로드됐는지 확인합니다. 이 셸의 서브셸에서 `XDG_CONFIG_HOME`에 임시 설정 디렉터리를 설정하고 `export`합니다. 별도의 임시 프로젝트 폴더를 `pj add <테스트 폴더> --label pj-smoke`로 등록합니다. `pj pj-smoke`를 실행하고 같은 서브셸에서 `pwd -P`가 테스트 폴더의 실제 경로인지 확인합니다. 검증이 끝나면 이번에 만든 임시 폴더를 정리합니다.

</details>

<details>
<summary>AI 업데이트 절차</summary>

1. 사용자가 실제로 쓰는 Bash 또는 zsh에서 `type -a pj`와 `type -a my-tui`로 명령을 확인합니다. `npm root --global` 아래의 `my-tui` 링크와 실제 실행 파일을 따라가 활성 체크아웃을 찾습니다. 업데이트 전 커밋을 `git rev-parse --short HEAD`로 기록하고 체크아웃의 `package.json`에서 `bin` 키가 `my-tui`인지 `pj`인지 확인합니다. 두 설치의 버전 문자열은 같을 수 있습니다.
2. 아래 직접 업데이트 절차에서 해당하는 경로를 따릅니다. 변경 사항이나 로컬 커밋이 있거나 링크가 다른 설치를 가리키면 보존하고 상황을 알립니다. `origin` 확인과 가져오기가 끝난 뒤, 이전 `my-tui` 링크가 확인된 경우에만 업데이트 전에 해제합니다.
3. 셸 설정에 현재 초기화 줄을 한 번만 남기고, 별도의 `pj` 함수나 별칭은 보존합니다. 새 대화형 셸에서 `type pj`, `pj --help`, `pj list`를 확인하고 AI 설치 절차의 임시 프로젝트 검증을 실행합니다. 업데이트 전후 커밋 해시와 확인 결과를 보고합니다.

</details>

## 직접 설치

Bash 또는 zsh, Node.js 22.12 이상, npm, Git, ANSI 터미널이 필요합니다. 새 PC에서 다음 명령을 실행합니다.

```sh
git clone https://github.com/dryadsoft/my-tui.git
cd my-tui
npm ci
npm run build
npm link
```

사용 중인 셸에 맞는 한 줄을 설정 파일에 추가합니다.

| 셸 | 설정 파일 | 추가할 내용 |
| --- | --- | --- |
| Bash | `~/.bashrc` | `eval "$(command pj init bash)"` |
| zsh | `~/.zshrc` | `eval "$(command pj init zsh)"` |

새 터미널을 열거나 표의 `eval` 명령을 현재 터미널에서 실행합니다.

프로젝트 목록과 방문 기록은 각 PC에 따로 저장됩니다. 새 PC에서는 해당 PC의 폴더를 `pj add`로 등록하세요.

## 직접 업데이트

아래 명령으로 현재 npm 전역 링크가 가리키는 저장소를 찾습니다.

```sh
cd -P "$(npm root --global)/my-tui" && pwd -P
```

저장소로 이동한 뒤 `git status --short --branch`로 변경 사항이 없는 `main`인지 확인하고, `git remote get-url origin`으로 GitHub의 `dryadsoft/my-tui` 저장소인지 확인합니다. 아래 명령으로 원격을 가져온 뒤 현재 커밋에서 `origin/main`으로 빨리 감기할 수 있는지 확인합니다. 확인 명령이 실패하면 로컬 작업을 보존하고 중단합니다.

```sh
git fetch origin && git merge-base --is-ancestor HEAD origin/main && echo "Ready to update"
```

`Ready to update`가 출력되면 아래 두 방법 중 하나만 실행합니다.

### 이미 `pj`를 쓰는 경우

`package.json`의 `bin`에 `pj`가 있으면 다음을 실행합니다.

```sh
git merge --ff-only origin/main && npm ci && npm run build
```

### 이전 `my-tui` 실행 명령에서 전환

`package.json`의 `bin`에 `my-tui`가 있고 해당 전역 링크가 현재 저장소를 가리키는지 확인합니다. `git show origin/main:package.json`에서 업데이트 대상의 `bin`이 `pj`인지 확인한 뒤, 아래 명령으로 이전 링크를 해제하고 새 실행 파일을 연결합니다.

```sh
npm unlink --global my-tui &&
git merge --ff-only origin/main &&
npm ci && npm run build && npm link
```

셸 설정의 이전 초기화 줄을 직접 설치 표의 한 줄로 교체합니다. 패키지와 설정 폴더 이름은 `my-tui`이며 기존 프로젝트 목록과 방문 기록을 그대로 사용합니다.

### 업데이트 확인

업데이트를 마치면 새 터미널에서 `pj --help`와 `pj list`를 실행합니다. 이미 열어 둔 터미널에서도 직접 설치 표의 `eval` 명령으로 셸 함수를 다시 불러올 수 있습니다.

## 빠른 시작

1. 프로젝트 폴더가 있는 디렉터리에서 `pj add`를 실행합니다. 원하는 폴더마다 `Space`로 선택하고 `Ctrl+S`로 저장합니다.
2. `pj`를 실행한 뒤 방향키로 프로젝트를 고르고 `Enter`를 누릅니다. 현재 셸이 해당 폴더로 이동합니다.

## 명령

| 명령 | 동작 |
| --- | --- |
| `pj --help` | 사용법 표시 |
| `pj` | 최근에 방문한 프로젝트가 위에 표시되는 선택기 열기 |
| `pj sub` | 이름이나 경로에 `sub`가 들어간 프로젝트 검색 |
| `pj swp` | `SampleWebProject`처럼 이름에 `s`, `w`, `p`가 순서대로 들어간 프로젝트 검색 |
| `pj "한글 앱"` | 공백을 포함한 검색어로 검색 |
| `pj -` | 현재 폴더를 제외하고 가장 최근에 방문한 프로젝트로 이동 |
| `pj add` | 폴더 탐색기에서 여러 프로젝트 등록 또는 등록 해제 |
| `pj add .` | 현재 폴더 등록 |
| `pj add ~/work/app --label "내 앱"` | 지정한 폴더를 원하는 이름으로 등록 |
| `pj list` | 등록된 프로젝트의 이름과 경로 출력 |
| `pj remove ~/work/app` | 프로젝트 등록 해제. 실제 폴더는 그대로 유지 |

### 프로젝트 선택기

명령에 입력한 검색어의 결과가 하나면 바로 이동합니다. 결과가 여러 개이거나 없으면 검색어가 입력된 선택기가 열립니다. 선택기에서는 문자를 입력하거나 `Backspace`로 검색어를 수정합니다. `↑`와 `↓`로 이동하고 `Enter`로 선택합니다. `Esc`로 취소하거나 `Ctrl+C`로 중단할 수 있습니다.

대소문자를 구분하지 않습니다. 이름 전체 일치, 이름 시작 부분 일치, 이름 일부 일치, 이름의 글자 순서 일치, 경로 일부 일치 순으로 표시합니다. 같은 순위에서는 최근에 방문한 프로젝트가 먼저 나옵니다. `add`, `list`, `remove`, `init`은 관리 명령으로 사용하므로 해당 이름을 검색하려면 `pj`를 열고 입력하세요.

### 폴더 탐색기

등록된 프로젝트의 공통 상위 폴더에서 시작합니다. 등록된 프로젝트가 없으면 현재 폴더에서 시작합니다. 프로젝트 선택기와 폴더 탐색기 모두 커서가 가리키는 항목의 경로만 하단 `Path` 줄에 표시합니다. 긴 경로는 앞부분을 생략합니다.

- `↑`와 `↓`로 커서를 이동하고, 문자를 입력하거나 `Backspace`로 검색어를 수정합니다.
- `Space`로 폴더를 선택하거나 선택을 해제합니다. 기존 프로젝트는 선택된 상태로 시작합니다.
- 탐색 화면에서 `Enter`로 폴더를 열고 `←`로 상위 폴더로 이동합니다. `Tab`으로 탐색 화면과 선택 목록을 전환합니다. 선택 목록에서 `Enter`를 누르면 해당 항목의 위치가 탐색 화면에 표시됩니다.
- `Ctrl+S`로 저장합니다. 등록 해제할 프로젝트가 있으면 `y`로 확정하거나 `n`으로 편집을 계속합니다. `Esc`로 취소하거나 `Ctrl+C`로 중단할 수 있습니다.

## 설정 파일

기본 경로는 `~/.config/my-tui/config.json`입니다. `XDG_CONFIG_HOME`이 설정되어 있으면 해당 디렉터리를 사용합니다. 기존 v1 `roots` 설정은 각 경로 자체를 프로젝트 하나로 읽으며, 다음 설정 변경 시 v2 `projects` 형식으로 저장합니다.

`pj`로 이동에 성공하면 설정 파일 옆의 `recent.json`에 최근 프로젝트 경로를 최대 100개까지 저장합니다. 이 기록은 터미널 간에 공유하며, 등록을 해제한 프로젝트는 선택 후보에서 제외합니다. `pj -`로 이동할 수 있는 기록이 없으면 현재 경로를 유지하고 오류를 표시합니다.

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

그다음 `~/.bashrc` 또는 `~/.zshrc`에서 설치할 때 추가한 `eval` 줄을 제거합니다.
