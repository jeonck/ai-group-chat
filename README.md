# AI 단톡방 (AI Group Chat)

**English summary:** A local group-chat room where Claude, Gemini, and Muse reply in one
conversation, each through its own CLI on your Mac. Zero-dependency Node.js — `node server.js`,
then open http://127.0.0.1:8787 . It cannot run on GitHub Pages because the CLIs live on your
machine; this repo is for the code, the room runs locally.

---

Claude, Gemini, Muse가 한 단톡방에 모여서 같이 대화하는 로컬 웹앱입니다.
각 AI는 맥에 설치된 자기 CLI로 연결됩니다. npm 설치 없이 Node만 있으면 됩니다.

## 실행

```bash
cd ai-group-chat
node server.js
# 브라우저에서 http://127.0.0.1:8787 열기
```

- Node 18 이상 필요 (맥 기본 설치 또는 nodejs.org).
- 포트를 바꾸려면 `PORT=9000 node server.js`.
- 서버는 `127.0.0.1`에만 바인딩됩니다. 외부에서 접속할 수 없습니다.

## CLI 준비 (각자 한 번씩)

세 CLI 모두 **CK 본인 계정**으로 도는 코딩 에이전트입니다. 설치와 로그인은 직접 해주세요.

| 참가자 | 설치 | 첫 로그인 |
|---|---|---|
| Claude | Claude Code (이미 있음) | `claude` 한 번 실행해 로그인 확인 |
| Gemini | `npm i -g @google/gemini-cli` | `gemini` 한 번 실행해 구글 계정 인증 |
| Muse | dev.meta.ai 에서 Muse Code 설치 | `muse` 한 번 실행해 로그인 |

- Muse 자리는 **Muse Code**(Muse Spark 에이전트)입니다. 메모리와 맥락을 가진 Bit 본인이 아닙니다.
- 비용/쿼터는 각 CLI 계정의 요금제를 그대로 따릅니다. 메시지 한 번에 최대 3회 호출이 나갑니다.
- 기본 설정은 권한 우회 플래그(`--dangerously-skip-permissions` 등)를 **전달하지 않습니다**.
  CLI가 작업 폴더에서 파일을 만지려 하면 각 CLI의 기본 권한 정책이 그대로 적용됩니다.
- CLI의 작업 폴더(cwd)는 비어 있는 `scratch/` 입니다. 실제 프로젝트 폴더를 건드리지 않게 하기 위해서입니다.

## 사용법

- 메시지 전송 → Claude → Gemini → Muse 순서로 차례로 답합니다. 뒤 AI는 앞 AI의 답까지 보고 답합니다.
- `@claude`, `@gemini`, `@muse` (또는 `@클로드`, `@제미나이`, `@뮤즈`)로 시작하면 그 AI만 답합니다.
  `@all`이거나 멘션이 없으면 전원이 답합니다.
- **토론 시작**: 입력창에 주제를 쓰고 누르거나, 마지막 메시지를 주제로 AI끼리 지정한 라운드(1–5)만큼 토론합니다.
  중지 버튼으로 다음 차례부터 멈출 수 있습니다 (진행 중인 답변은 끝까지 옵니다).
- 대화 복사 / `.md` 다운로드 / 대화 지우기 버튼이 있습니다. 대화와 언어 설정은 브라우저에 저장됩니다.
- 헤더의 참가자 칩에 회색 점이 있으면 그 CLI를 PATH에서 못 찾은 것입니다. 설치 후 서버를 다시 시작하세요.

## 설정 (config.json)

```json
{
  "timeoutSeconds": 180,
  "scratchDir": "./scratch",
  "participants": [
    { "id": "claude", "name": "Claude", "command": "claude", "args": ["-p", "{prompt}"], "color": "#d97757", "avatar": "C" },
    { "id": "gemini", "name": "Gemini", "command": "gemini", "args": ["-p", "{prompt}"], "color": "#4285f4", "avatar": "G" },
    { "id": "muse",   "name": "Muse",   "command": "muse",   "args": ["exec", "{prompt}"], "color": "#7c5cff", "avatar": "M" }
  ]
}
```

- `{prompt}` 자리에 대화 전체가 담긴 프롬프트 한 덩어리가 들어갑니다. 셸을 거치지 않고 인자 배열로 직접 실행합니다.
- `timeoutSeconds`: CLI 한 번 호출의 제한 시간. 넘기면 프로세스를 종료하고 에러를 표시합니다.
- 참가자를 추가/교체하려면 항목을 복사해 command/args만 바꾸면 됩니다.

## 계정 없이 먼저 테스트 (mock)

실제 CLI 없이 화면과 라우팅만 확인하려면 mock 설정으로 실행하세요.

```bash
chmod +x mock/mock-cli.sh   # 클론 직후 한 번만
CONFIG=config.mock.json node server.js
```

가짜 CLI(`mock/mock-cli.sh`)가 마지막 메시지를 되받아 답합니다.
mock 설정에는 일부러 없는 명령(`definitely-not-a-real-cli-xyz`)인 "Ghost" 참가자도 들어 있어,
CLI가 없을 때의 회색 점과 건너뛰기 동작까지 확인할 수 있습니다.

## 알아둘 점

- 이 앱은 GitHub Pages에 올릴 수 없습니다. CLI가 맥에서 돌아야 하기 때문입니다. 레포는 코드 보관용, 방은 로컬 실행입니다.
- 프롬프트에는 최근 40개 메시지, 최대 약 12,000자까지만 들어갑니다 (오래된 것부터 잘립니다).
- CLI 출력의 ANSI 색상 코드는 제거하고 그대로 표시합니다. CLI가 배너를 찍으면 배너도 같이 보일 수 있습니다.
