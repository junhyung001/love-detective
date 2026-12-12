# 시스템과 코드 경계

목표 설계다. 현 골격의 실행 범위는 [README](../../README.md)를 따른다.

```mermaid
flowchart LR
  B[Mobile / Desktop] -->|HTTPS static| C[Cloudflare Pages]
  B -->|HTTPS /v1 and WSS /ws| P[API DNS / TLS]
  subgraph Lightsail
    P --> N[Nginx]
    N --> S[Java 21 Spring Boot]
    S -->|Lua| R[(Redis)]
    S --> M[Actuator Micrometer]
    M --> A[Alloy candidate]
  end
  S -->|TLS JPA| D[(PostgreSQL)]
  A --> G[Grafana Cloud]
  B -. consent .-> U[GA4]
```

Pages는 앱과 승인 WebP만 호스팅한다. app.example.test와 api.example.test는 같은 사이트의 **별도 출처** 예시다. Pages의 자동 프록시를 전제하지 않는다. 외부 API DNS 프록시가 있다면 IPv4 브라우저→IPv6 원본, TLS 양 구간, WSS 업그레이드와 캐시 우회를 실측한다. 외부 DB와 모니터링 송신은 별도 경로다.

## Spring 모듈식 단일 앱

`dev.lovedetective` 아래 기능 패키지, 각 패키지 내부에서 HTTP/메시지 어댑터 → 유스케이스 → 도메인·저장소 인터페이스 → Redis/JPA 어댑터로 의존한다. 처음엔 같은 프로젝트의 패키지로만 구분한다.

|패키지|소유 데이터·권한|협력 경계|
|---|---|---|
|session|게스트 인증·쿠키, CSRF, 연결 세대, 임시 ID|Principal을 내부 게스트 키에만 매핑한다. 상태 조회용 조합은 아래 application 담당.|
|room|친구 코드·정원·호스트, 공통 방과 재대결 의사|게임 시작·나가기 복합 전이는 application의 단일 스크립트로 요청한다.|
|matching|FIFO, 티켓·만료·취소|무작위 상대는 대기 순으로 선정한다. 양측 단일 활동을 검증한다.|
|puzzle|승인 버전 로드·사진 좌표 판별·공개 DTO|원본·정답은 내부 전용. 진행 중 불변 버전 유지.|
|game|개인 턴·제출·마감·등급·승자, 결과 보관과 재처리|전이 조건은 Lua에 일원화한다. 결과 전용 공개 변환기를 둔다.|
|application|REST 명령·상태 조회, 여러 모듈을 가로지르는 원자 작업 조율|개별 서비스를 연쇄 호출해 정원을 예약하지 않는다. Lua 호출 후 개별 STOMP 신호를 보낸다.|
|analytics|익명 행동 원장·일별 집계, 기술 계측|게임 쓰기를 기다리게 하지 않는다. 결과를 재집계할 수 있다.|
|global|시계·오류 매핑·기본 인프라|게임 규칙과 상태는 두지 않는다.|

**쓰기 경로** 세션과 입력 검증 → 필요 시 승인 사건 버전 선조회 → Redis Lua가 자격·현재 버전·시간·멱등성을 다시 검사하고 전이 → 개인별 안전한 스냅샷 생성 → STOMP 갱신 알림. 조사 좌표는 애플리케이션이 서버 전용 영역과 대조한 뒤 버전·대상 단서만 Lua에 전달한다. 시작 시 허용 선택지 ID, 핵심 ID 2개, 정답 ID도 게임 내부에 고정해 마감 시 DB를 기다리지 않는다. Lua 안에는 외부 I/O가 없다.

**읽기 경로** 로그인 없는 게스트 인증 → 만기 전이 반영 → 같은 버전의 본인 상태·상대 공개 진행만 원자적으로 읽고 승인된 투영으로 응답. 사용자별 DTO와 결과 전용 DTO에만 직렬화 권한이 있다. JPA 엔티티, Redis hash, 내부 사건 JSON 직접 반환 금지. 진행 중 필요한 사건 정보는 버전별 메모리 캐시(활성 게임 핀, 미사용 LRU 최대 32개 후보)로 제한한다. 1,000개를 매 요청 조회하거나 이미지 바이트를 JVM에 적재하지 않는다.

## React 구조

- `src/app`에서 세션 부트스트랩·STOMP 생명주기·명령 직렬화, `src/api`에서 엄격한 DTO, 쿠키 포함 fetch와 오류 처리, `src/features/{home,lobby,matching,game,result}`에서 표시만 담당한다. Answer는 Game 내부 패널이다. React 상태와 reducer로 시작한다.
- 가장 높은 revision의 스냅샷 하나를 유지한다. 제출 확인, 줌/팬, 선택 증거는 탭 메모리다. 게임 ID가 달라지면 폐기한다. 턴·승패 낙관적 계산 금지. 오프라인에서 버튼을 막고 마지막 수락 여부를 확인한다.
- 원본 정사각 이미지 실제 표시 영역에서 여백을 빼고 포인터를 CSS 변환의 역행렬로 되돌린 뒤 원본 폭·높이로 나눈다. 여백과 드래그·핀치 종료는 조사하지 않는다. 발견 중심에만 마커를 그린다. 시각 확대와 키보드 포커스를 분리한다. 예시로 좌상단 (20,100) 폭 300이면 (170,250)은 (0.5,0.5)다. 중심 2배 확대 후에도 중심은 같다.
- 시스템 시각과 서버 시각 차이는 표시용으로 보정하고 종료 판정은 조회한다. 하트비트와 탭 복귀 시 실제 상태를 다시 읽는다. 상대 알림과 요청 응답이 역전돼도 revision을 되돌리지 않는다.

## 신뢰 경계와 확장 조건

브라우저, 링크·사진, 외부 수집기는 신뢰하지 않는다. API만 Redis/PG에 접근한다. [보안](../engineering/SECURITY.md)과 [장애 대응](../operations/RUNBOOK.md)을 따른다. 인스턴스 1개, 내장 STOMP 브로커와 단일 Redis가 전제다. Redis Cluster 슬롯 분할이나 앱 수평 확장은 별도 설계와 비용 승인 전 금지한다.
