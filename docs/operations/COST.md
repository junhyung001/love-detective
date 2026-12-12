# 월 서버 기본료 ≤ US$5

2026-12-12에 확인한 공개 가격표 기준의 후보안이다. 실제 리전·통화·세금·무료 자격·계정 한도와 네트워크는 구매 직전 다시 확인한다. 이번 작업에서 유료 자원을 만들지 않는다.

|구성|월 기본료 가정과 조건|실패 시|
|---|---|---|
|[Lightsail Linux](https://aws.amazon.com/lightsail/pricing/)|IPv6 전용 1GB $5, SSD 40GB, 표기 전송 2TB. 리전별 예외 확인. IPv4 포함 $5는 0.5GB, 1GB는 $7.|[IPv6 전용 제약](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-ipv6-only-plans.html) 검증 실패 시 구매 보류. $7 자동 전환 금지.|
|[Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/)|Free $0 가정. 월 빌드 500, 파일 20,000개, 단일 파일 25MiB 한도 확인. 승인 이미지 1,000개도 버전 수 별도 계산.|불필요한 빌드·대용량 이미지 축소. 도메인 등록 별도.|
|[Neon PostgreSQL](https://neon.com/pricing)|Free 후보 $0. 조회 당시 프로젝트당 월 100 CU-hr, 저장 1GB, egress 5GB 표기. 실제 플랜 재확인.|유휴 최소 연결 0, 상시 SQL 폴링 금지. 0.25 CU × 24h × 30일 = 180 CU-hr이므로 항시 가동 전제 금지.|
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
2. 승인된 시험 환경에서 IPv4/6 사용자→API 원본, 관리 접속, 패키지·인증서 갱신, PG 실제 호스트 AAAA·TLS·연결 풀, Grafana 발신, 복구 경로를 각각 확인한다. [Cloudflare IPv6 설정](https://developers.cloudflare.com/network/ipv6-compatibility/)이나 제공자의 지원 안내만으로 도달성을 간주하지 않는다.
3. 일별 사용량과 월말 전망(누적/경과일×월일수)을 함께 점검한다. 무료 한도 70%는 원인 확인, 90%는 홍보·비핵심 수집 축소와 신규 진입 검토, 초과 예상은 진행 중 판을 안전하게 종료하고 신규 시작을 막는다. 자동 증설·유료 업그레이드 금지. 지출이 필요한 대안은 소유자에게 다시 제시한다.
