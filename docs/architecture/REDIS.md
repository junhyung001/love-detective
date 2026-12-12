# Redis 단일 인스턴스 · 키와 복구

키는 환경별 분리 인스턴스에서 `ld:v1:`로 시작한다. g는 내부 게스트 UUID, r은 방, t는 티켓, m은 게임, s는 A/B다. 인증용 난수는 원문으로 저장하지 않는다. TTL은 청소 수단이다. 비즈니스 만기는 저장된 절대 시각과 작업자·접근 시 검사를 사용한다.

|접미사|자료형과 값|작성 주체·수명|
|---|---|---|
|`session:<tokenDigest>`|Hash g, csrfDigest/재발급 재료, expiresAt|session, 절대 24h. 활동 진입·재대결 시 잔여 15분 미만은 거부 후 유휴 시 갱신.|
|`guest:<g>`|Hash activity, t/r/m, seat, revision, generation, offlineAt, leaseUntil, visitId, lastActiveAt|application, 세션 만료+15분. 연결과 활동 역참조.|
|`connections:<g>`|ZSet socketId → leaseUntil|session, 10초 하트비트로 30초 임대. 마지막 소켓 만료/소실부터 유예. 만료 멤버는 명시 정리.|
|queue, queueDue|ZSet t → FIFO 순번 / 만료 ms|matching, 전역 키 TTL 없음. 활동과 동시 ZREM. `seq` INCR로 순번 부여.|
|`ticket:<t>`|Hash g, createdAt, expiresAt, outcome|matching, 60초 유효, 종료 후 10분 정리.|
|`code:<6 digits>`|String r|room, 생성 시 SET NX PX 300000, 시작/닫기 시 r 일치 확인 후 삭제. 충돌은 새 난수 최대 5회 재시도.|
|`room:<r>`|Hash mode, status, A/B guest, code, m, lobbyDue, rematchDue, votes|room, 활성 영속. 종료·해제 뒤 10분 TTL.|
|`game:<m>`|Hash r, mode, caseId/version, allowedAnswers, privateKeyIds, correctAnswerId, start/deadline, state, reason, previousGameId|game, 활성 TTL 없음. 종료 후 아래 묶음 정책.|
|`player:<m>:<s>, found:<m>:<s>`|Hash g, remaining, state, submittedAt, choice, selectedIds / Set clueId|game, 게임과 같은 수명. 과거 방에 있던 사실만으로 다른 경기 결과를 읽지 못하도록 m마다 해당 g를 비교한다.|
|due|ZSet kind:id:generation → 절대 처리 ms|application, 만기·연결·청소 일정. 유효 버전 검증 뒤 제거.|
|`request:<g>:<uuid>`|String 요청 지문과 최소 영수증(자원 ID, 성공 종류)|application, 15분. 응답 원문·잠긴 데이터 없음.|
|`result:<m>, pending`|Hash 불변 결과, 내부 참여자, digest, status, attempt / ZSet m → 재시도 ms|game, 종료와 동시에 생성. PG 확인 전 TTL 없음.|
|`limit:<scope>:<digest>`|String counter|session, 창 만료와 함께 폐기. 단기 일방향 키.|

## 원자성과 복구 계약

- 쓰기마다 게스트·활동·소켓·게임 버전·마감·권한·중복을 검사한다. 같은 키·정규화 본문·동일 메서드 및 경로는 효과 없이 최신 본인 상태를 돌려준다. 다른 지문은 IDEMPOTENCY_CONFLICT. 만료 후 클라이언트는 오래된 명령 재전송 금지. 자연 제약(티켓, 현재 방, 제출 플래그, 이미 연 단서, 종료 상태)은 독립 적용한다.
- Lua는 롤백 엔진이 아니다. 자료형·한도·모든 분기를 쓰기 전에 검사하고 명령 수를 제한한다. 이미 열린 단서는 재사용, 신규는 잔여 >0 확인 후 SADD가 1일 때만 차감한다. 매칭은 최다 32개 후보만 보고 유효 티켓을 두 게스트의 활동과 함께 제거한다. 청소도 1초 간격 최대 64개씩 처리하고 밀린 작업은 다음 주기로 이월한다. 매칭 큐 전체 순회·KEYS 금지.
- 종료 Lua가 불변 결과·pending·방 전이·revision을 기록한다. 매 작업은 결과를 읽어 [PG 트랜잭션](ERD.md)을 시도한다. 응답 유실과 중복 워커에도 같은 digest와 두 좌석 확인 뒤에만 STORED로 바꾸고 ZREM한다. 실패 시 1, 2, 4, … 최대 60초 + jitter로 계속 재시도한다. 60초 초과 시 경보와 새 게임 차단. 저장된 게임·개인·발견·결과는 확인 후 10분 TTL, 방 종료는 결과와 별도다. 오래된 게임 청소가 새 활동 역참조를 지우지 않게 m을 비교한다.
- Redis AOF everysec와 noeviction 후보. 쓰기 전 여유를 감시한다. 사용량 75%면 신규 입장·게임을 멈추고 종료·저장 공간을 확보한다. OOM·스크립트 오류 시 fail closed, 손상된 묶음을 정상으로 간주하지 않는다. 전역 인덱스는 복구 시 점진 SCAN으로 원본과 대조한다.
- Spring 재시작 시 신규 진입을 막고 pending·만기·세대·큐를 재검사한다. STOMP 연결 복원이 필요하다. 이미 시작된 유예는 연장하지 않는다. 남은 임대 만료부터 15초 뒤 기권, 기존 게임 시계는 멈추지 않는다. DB 미연결 시 새 판 차단, 캐시가 살아 있는 판만 계속 진행한다. 결과 공개에 필요한 버전이 없으면 503으로 재시도한다.
- Redis 복구 후 PG 확정 결과가 같은 m에 있으면 재판정하지 않고 확정본으로 닫는다. 불명확한 AOF 꼬리 유실 또는 불완전한 활성 묶음은 강제 승패 없이 무효·소속 해제·재입장 안내. PG 없는 미저장 결과의 완전 유실은 복구를 보장하지 못한다. 유실 허용 승인 전 출시 금지.

근거는 [Redis 스크립트 격리](https://redis.io/docs/latest/develop/programmability/eval-intro/)와 [AOF 내구성](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)이다. Redis와 PG 사이 원자성은 없다.
