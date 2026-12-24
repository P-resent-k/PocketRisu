# RapidCBS (실험)

설정 > 고급 설정 > 개발·실험 > 실험적 요소 보이기 > RapidCBS 가속 사용.
`rapidCbs`가 명시적으로 켜져 있어야 동작한다. 실험적 요소를 숨기면
설정만 보이지 않으므로, 복귀하려면 가속을 직접 끈다.

- SidePocket 1.4.9의 `src/mods/builtin/rapidcbs-accel/client.js` (0.2.0,
  GPL-3.0-or-later)를 TypeScript로 이식했다. [소스 배포처](https://sidepocket.l1ilili1lili1li1.workers.dev/sidepocket-source.zip)
  (검토한 압축 파일 SHA-256: `c5e8c6a2623077859be4c2b6767b9f24f3a11642ea93846efe2831dc9f36e47d`).
- [panpka/RapidCBS](https://github.com/panpka/rapidcbs)의 공식 SDK
  `@panpka/rapidcbs@0.3.2` (GPL-3.0-or-later)를 사용한다. SidePocket
  관리 서버, 브리지, 자동 업데이트, 빌드 결과물 패치는 사용하지 않는다.
- 300자 이상이거나 조건·반복·목록 등 대상 문법을 포함한 입력에서
  브라우저가 같은 출처의 WASM을 지연 로드한다. 초기화 중에는 기존
  파서를 사용한다. 호환 모드, 깊이 512, 렌더당 할당 예산 16 MiB로
  실행한다. 이 예산은 전체 탭 메모리의 상한이 아니다.
- 일반 문자열은 즉시 반환한다. 사용자 정의 변수·함수, 재귀 호출,
  별도 DB를 받은 호출은 기존 파서에 맡긴다. 변수 쓰기는 렌더 성공
  후에만 반영한다. 초기화 실패 또는 연속 3회 렌더 실패 시 새로고침
  전까지 WASM 호출을 중단한다.

검증: `pnpm exec vitest run src/ts/parser/tests/cbs/rapidcbs.test.ts`.
실제 WASM과 합성 데이터로 기존 파서의 출력 및 상태 변경을 대조한다.
