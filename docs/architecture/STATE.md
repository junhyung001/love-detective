# 상태 머신과 경합 명세

모든 변경은 인증된 요청 또는 서버 작업자가 단일 Redis 인스턴스의 짧은 Lua로 수행한다. 아래 화살표가 없는 전이는 거부한다. 기본 시각은 Redis TIME ms다. 만료 처리 지연은 허가 근거가 될 수 없다.

## 활동·매칭

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> QUEUED: enqueue
  QUEUED --> IDLE: cancel / expiry / disconnect grace
  QUEUED --> PLAYING: pair
  IDLE --> PLAYING: pair with waiter
  IDLE --> ROOM: create or join
  ROOM --> IDLE: leave or close
  ROOM --> PLAYING: host starts
  PLAYING --> FINISHED: submitted / timeout / forfeit
  FINISHED --> PLAYING: both consent
  FINISHED --> IDLE: leave or window closes
```

|출발 → 도착|권한·조건|원자 효과·실패|
|---|---|---|
|IDLE → QUEUED|본인, 유효 세션·연결|티켓 1개 생성, FIFO 삽입, 60초 만기. 이미 활동 중이면 충돌.|
|QUEUED → IDLE|티켓 소유자 취소 또는 서버 만료|티켓 일치 시에만 제거한다. 재대기 후 과거 취소는 무효다.|
|QUEUED + 신규 IDLE → 양측 PLAYING|서버, 서로 다른 연결된 두 사람·승인 사건|유효 선두와 신규 요청을 함께 소비해 방·게임·두 좌석을 만든다. 매칭 확정 후 취소는 충돌, 상태 재조회.|
|QUEUED + QUEUED → 양측 PLAYING|서버, 재연결 또는 유지 작업|동일 검증. 오래된·만료된 티켓은 제거하고 일시 단절은 유예까지 건너뛴다.|
|IDLE → ROOM|본인 생성/입장|대기 A 또는 참여 B. 과거 게임 종료 신호로 새 방에 영향을 줄 수 없다.|

대기 취소·만료·성공은 동일 티켓에서 하나만 확정된다. OUTCOME은 MATCHED/CANCELLED/EXPIRED. 이미 활동 중인 게스트의 다른 모드 진입은 거부한다. 친구 전환은 취소 성공 뒤 별도 명령이다.

## 공통 방과 게임

|객체|현재 → 다음|트리거·검사와 효과|
|---|---|---|
|친구 방|없음 → WAITING → READY|호스트 A 코드 할당, 다른 세션 B 입장. 생성 후 5분까지만 대기. 코드가 같아도 동일 게스트는 두 좌석을 차지할 수 없다.|
|친구 방|READY → WAITING|B 이탈/유예 종료. 호스트만 남는다.|
|친구 방|WAITING/READY → CLOSED|A 이탈/유예 종료 또는 대기 만기. 코드 회수, 전원 IDLE.|
|공통 방|READY → ACTIVE 또는 없음 → ACTIVE|친구 A 시작 또는 자동 매칭. 두 좌석 연결, 참여 자격, 사건 준비 확인. 초대 코드 폐기.|
|게임|없음 → ACTIVE|새 gameId, 시작·마감 시각, 두 플레이어 INVESTIGATING, 각 10턴.|
|개인|INVESTIGATING → INVESTIGATING / SUBMITTED|본인 조사 / 유효 증거 1~2개와 결론 제출. 제출 후 답안은 변경할 수 없다. 종료 시 개인 입력 상태를 동결하고 판정 결과와 분리한다.|
|접속|ONLINE ↔ GRACE|정상 연결 종료를 감지한 순간 또는 끊김을 모르면 마지막 소켓 임대가 만료된 순간부터 15초. 세션·세대 일치 재연결만 복원. 제출자도 종료 전 유예 초과·명시 퇴장 시 기권.|
|게임·방|ACTIVE → FINISHED / POSTGAME|전원 제출(ALL_SUBMITTED), 마감(TIMEOUT), 기권(FORFEIT 또는 BOTH_FORFEIT) 중 최초 사유로 종료. 미제출 상태 확정, 결과와 저장 대기를 함께 생성한다. 방은 POSTGAME이다.|
|결과 저장|PENDING → STORED|서버 작업자가 PG 트랜잭션을 확인한다. 실패는 PENDING 유지. 게임의 종료 자체는 되돌리지 않는다.|
|방|POSTGAME → ACTIVE|정상 종료 후 30초 이내 양측 동의·연결. 새 게임 ID와 다른 사건. old gameId 명령 거부.|
|방|POSTGAME → CLOSED|누군가 나감 또는 30초 경과. 재대결 불가. 나간 좌석 또는 만료된 활동만 해제. 재대결 의사 표명은 취소 대신 나가기를 사용한다.|

FINISHED 활동과 방의 수명은 다르다. 한 명이 먼저 나가 방이 닫히면 해당 게스트만 IDLE로 보내고 상대의 FINISHED와 gameId는 종료 후 30초까지 유지한다. 재대결 기한은 null, 두 동의 값은 false로 보낸다. 남은 게스트가 나가면 현재 gameId를 확인하고 바로 IDLE로 보낸다. 기권자도 FINISHED를 거쳐 즉시 IDLE로 돌아간다. 양측 기권은 방을 바로 닫는다. 참여 세션은 결과 보존 기간 중 gameId로 재조회할 수 있다. 기권 방은 동의 불가다.

## 경합 처리 우선순위

1. 인증·접근·요청 식별을 확인하고 현재 활동의 마감과 유예 중 **먼저 도래한 시각**부터 적용한다. 같은 시각이면 마감 우선, 두 유예만 같으면 양측 기권. 지연된 작업자와 모든 명령·조회가 같은 판정 경로를 사용한다. 스크립트 처리 시각 ≥ 만료 시각이면 늦은 요청이다.
2. 같은 시각의 유효 명령은 Redis 처리 순으로 직렬화한다. 방 3인 동시 입장은 한 명만 성공. 시작이 이탈보다 빠르면 이전 대기방 이탈은 충돌이고 현재 gameId로 확인한 이탈만 기권, 이탈 선행 시 시작 실패. 조사 선행 시 해당 턴을 반영하고, 제출 선행 시 조사를 거부한다. 상호 제출은 마지막 전이가 한 번만 닫고 시각 동률은 규칙으로 판정한다.
3. 재연결이 유예보다 빠르면 기존 만료 작업은 세대 비교로 무효다. 종료가 빠르면 재연결로 복원할 수 없다. 이전 소켓의 늦은 종료는 새 연결을 끊지 않는다. 앱 재시작은 [복구 정책](REDIS.md)을 따른다.
4. 결과 쓰기는 종료와 분리된 재시도다. 동의·나가기·만료 중 방과 현재 gameId가 일치하는 최초 전이만 유효하다. PG 확인 전 결과를 키 TTL로 제거하지 않는다.
