# 월 서버 기본료 ≤ US$5

2026-12-12~13에 확인한 공개 가격표 기준의 후보안이다. 실제 리전·통화·세금·무료 자격·계정 한도와 네트워크는 구매 직전 다시 확인한다. 이번 작업에서 유료 자원을 만들지 않는다.

|구성|월 기본료 가정과 조건|실패 시|
|---|---|---|
|[Lightsail Linux](https://aws.amazon.com/lightsail/pricing/)|IPv6 전용 1GB $5, SSD 40GB, 표기 전송 2TB. 리전별 예외 확인. IPv4 포함 $5는 0.5GB, 1GB는 $7.|[IPv6 전용 제약](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-ipv6-only-plans.html) 검증 실패 시 구매 보류. $7 자동 전환 금지.|
|[Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/)|Free $0 가정. 월 빌드 500, 파일 20,000개, 단일 파일 25MiB 한도 확인. 승인 이미지와 과거 버전 수를 함께 계산.|불필요한 빌드·대용량 이미지 축소. 도메인 등록 별도.|
|[Supabase PostgreSQL](https://supabase.com/pricing)|Free 후보 $0. 프로젝트 DB 500MB, 일반 송신 월 5GB, 비활성 1주 후 중지 가능. [IPv6 직접 연결](https://supabase.com/docs/guides/database/connecting-to-postgres)을 검증한다.|사전·인덱스·게임 결과·이벤트·보존량을 합산한다. 이미지 파일은 Pages에 둔다. Pro 월 $25 이상 자동 전환 금지.|
|[Gemini 무료 분류](https://aistudio.google.com/docs/pricing#gemini-decision)|게임 중 미해결 질문만, API 지출 허용액 $0. 자격·한도·개인정보 검증 후 별도 활성화.|한도·장애 시 신규 시작 차단과 기존 경기의 로컬 처리. 종량제·외부 임베딩·유료 예비 판정 없음.|
|[Grafana Cloud](https://grafana.com/pricing/)|Free 후보 $0, 활성 시계열 10k 표기. 메트릭만 선별한다.|레이블·빈도·수집기 RSS를 줄인다. 로그 전량 전송 금지.|
|[GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)·GA4|공개 저장소 표준 Linux 러너, 분석 기본 사용 가정 $0. 유료 확장·내보내기 제외.|유료 러너·장기 아티팩트·외부 유료 연동 금지.|

표의 전제에서 월 서버 기본료 합은 $5다. 세금·환전·전송 초과·스냅샷·백업 보관·별도 IP·도메인·모델 비용까지 포함한 청구액 보장이 아니다. 영수증과 무료 계정 상태를 소유자가 확인한다. 알림은 결제를 차단하지 않는다.

## 1GB 안에서 먼저 측정할 항목

|구성|임시 목표 MiB|
|---|---:|
|OS·커널·Nginx|200|
|Spring JVM 전체 RSS, Xmx256m 출발|430|
|Redis RSS, 데이터 maxmemory 96MiB|140|
|Alloy와 exporter|80|
|미할당·버스트·AOF 재작성 여유|174|

1,024MiB 가정이다. heap 외에 metaspace·스레드·direct buffer·JIT도 측정한다. 실가용 RAM과 RSS 합을 대조하고 AOF 재작성·배포 중 이중 프로세스·파일 캐시 영향을 확인한다. 운영은 한 번에 JVM 하나, 외부 PG, 미리 만든 JAR로 시작한다. 로컬 Compose 전체를 운영에 넣지 않는다.

## 승인 경계

1. 리전·리소스·기본료·초과 단가·무료 만료·삭제/복원 방법을 제시하고 **생성 전 개별 승인**을 받는다. 기존 무료 환경이 없으면 임의 결제 없이 로컬만 사용한다.
2. 승인된 시험 환경에서 IPv4/6 사용자→API 원본, 관리 접속, 패키지·인증서 갱신, PG 실제 호스트 AAAA·TLS·연결 풀, Gemini와 Grafana 발신, 복구 경로를 각각 확인한다. [Cloudflare IPv6 설정](https://developers.cloudflare.com/network/ipv6-compatibility/)이나 제공자의 지원 안내만으로 도달성을 간주하지 않는다.
3. 일별 사용량과 월말 전망(누적/경과일×월일수)을 함께 점검한다. 무료 한도 70%는 원인 확인, 90%는 홍보·비핵심 수집 축소와 신규 진입 검토, 초과 예상은 진행 중 판을 안전하게 종료하고 신규 시작을 막는다. 자동 증설·유료 업그레이드 금지. 지출이 필요한 대안은 소유자에게 다시 제시한다.

## 무료 분류 용량과 차단

2026-12-13 [공식 한도표](https://aistudio.google.com/docs/rate-limits#gemini-decision)의 Gemini Decision 1 무료 예시는 **프로젝트당** 200 RPM, 입력 50,000 TPM, 10,000 RPD다. 실제 모델·계정 한도와 가용량은 다시 확인한다. 분당 창과 태평양 시각 자정의 일일 창을 구분하고 일광절약시간을 처리한다. 키 추가로 한도를 늘리지 않는다.

- `make question-audit PEAK=400 DAILY=20000 TOKENS=1000 HIT=95`는 로컬 처리 대상 질문 시도 수, 가정한 적중률(퍼센트), 호출당 입력 토큰을 받는 계산 예시다. 분당·일일 호출은 각각 `ceil(시도 수 × (100 − HIT) / 100)`, TPM은 분당 호출 × 입력 토큰이다. 예시는 20 RPM, 20,000 TPM, 1,000 RPD다. HIT 80이면 80 RPM이어도 80,000 TPM이다. 경계와 초과 모두 별도 표시한다. 예측치를 과금 허가나 실제 처리 인원으로 해석하지 않는다.
- 턴을 쓰지 않는 미해결·반려 시도도 발생한다. 실제 전송 대상이 되는 시도와 피크 1분·하루의 다른 사용량을 포함한다. 라운드 시간 상한이 없어 동접 수나 유효 질문 9회로 총량을 역산하지 않는다. 최대 목표 95%는 실측 전제나 비용 차단 기준으로 쓰지 않는다.
- 무료 전용 프로젝트, 과금 연결 없음, 사용 가능 모델·계정과 [이용 조건](../engineering/SECURITY.md)을 확인한다. 매 전송 전 지시문·후보를 포함한 보수적 토큰 상한과 호출 1건을 함께 예약한다. 잔여량을 모르거나 한 요청분을 확보하지 못하면 전송하지 않는다. 제공자 제한·장애에는 [복구 절차](RUNBOOK.md)를 적용한다. 유료 전환과 실제 API 호출은 이번 하네스 작업에 없다.
- Redis에서 가변 질문 캐시는 게임·결과 저장 공간보다 먼저 줄인다. 힙과 Redis에 사전 전체를 복제하지 않는다. 버전별 로드 크기와 게임당 RSS, 실제 Redis MEMORY USAGE, DB 테이블·인덱스·일별 증가를 측정한다. 공급자 무료 범위 또는 서버 안전 여유를 넘길 것으로 보이면 출시와 증설 판단을 소유자에게 올린다.
