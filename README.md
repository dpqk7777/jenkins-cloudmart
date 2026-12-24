# CloudMart — AI & Cloud Technology Store

Jenkins CI/CD 교육용 Node.js 웹 서비스. 외부 npm 의존성 없이 실행하며 실제 결제·배송은 없다. Node.js 22 이상 지원, 교육 권장 24 LTS. Linux/WSL 기준.

## 로컬 실행
```bash
npm ci
npm test
npm run build
npm start
```
http://localhost:3000 접속. 개발 모드: `npm run dev`. 테스트는 임시 디렉터리에서 실행되므로 실제 주문을 변경하지 않는다. 프로젝트 루트에서 실행하면 기본 데이터는 `data/store.json`에 저장되며 재빌드 후에도 유지된다. 다른 위치에서 실행하는 경우 `DATA_FILE`에 절대 경로를 지정한다. 운영 환경은 `shared/store.json`을 사용한다. 단일 프로세스 교육용 저장소이며 인증/결제/동시 다중 인스턴스 지원은 없다.

## 기존 5일차와 연결
별도 GitHub 저장소 `jenkins-cloudmart-node`와 Multibranch Job `day05-cloudmart-multibranch` 권장. main/develop 브랜치 검색 및 Push webhook을 새 저장소에도 등록한다. 기존 FastAPI Job 및 서비스는 유지한다. Jenkins와 배포 서버에 시스템 전체에서 사용할 수 있는 Node.js 24와 npm 설치. Jenkins 계정에서 node/npm 접근 확인. 기존 SSH Agent, JUnit 플러그인, `ec2-fastapi-deploy-key`, `FASTAPI_DEPLOY_HOST`, `/var/lib/jenkins/.ssh/day05_known_hosts`를 재사용한다. AWS fastapi-sg에 TCP 3000 소스로 내 IP와 jenkins-sg 추가. Jenkins 글로벌 변수 `CLOUDMART_DEPLOY_ENABLED`를 `true`로 지정하기 전에는 CI와 패키징만 실행한다.

배포 서버 ubuntu 계정으로 `scripts/prepare-ec2.sh` 내용을 실행한다(예: 학생 PC/기존 관리자 SCP로 파일 복사 후 `bash prepare-ec2.sh`). 기존 deploy 사용자와 SSH 키가 이미 등록된 환경 전제. 기존 FastAPI 서비스는 8000, CloudMart는 3000. 준비가 끝나면 Jenkins 전역 변수 활성화 및 main Build 실행. Webhook Push에 따라 이후 자동 배포. 배포 스크립트는 릴리스 교체 및 systemd 재시작을 수행하며 Health Check에서 실제 커밋까지 검증한다. 자동 롤백/무중단 배포는 지원하지 않는다.

## 다음 실습: 할인 기능
현재는 할인이 0%이다. develop에서 테스트 `v1 baseline`의 예상 할인 25800, 총액 232200으로 변경(테스트 이름도 변경). 코드 변경 전 CI 실패를 확인한다. `src/store.js`의 `discountPercent: 0`을 `discountPercent: 10`으로 변경, `npm version 1.1.0 --no-git-tag-version`으로 버전 및 잠금 파일 수정. 테스트 성공 후 main PR merge. 20만원 이상 주문 할인 배너가 자동 노출되며, 장바구니와 서버 주문 계산에 적용된다. 이 할인 테스트와 함께 `server calculates price`의 단일 129000원 주문은 할인되지 않는 것도 유지된다.

## Version 1.1.0

New features:

- 10 percent discount for orders of 200000 KRW or more
- Dynamic promotion banner
- Discount calculation in cart and backend
- Automated validation of discount policy

Deployment:

GitHub -> Jenkins -> Amazon EC2

## Version 1.3.0

New features:

- Amazon ECR based CI/CD
- Immutable image tags
- Digest based image deployment
- Order cancellation
- Inventory restoration
- Duplicate cancellation prevention
- Backward compatible order status
- Twenty-four automated application tests

Deployment:

GitHub -> Jenkins -> Docker Build
-> Container Test -> Amazon ECR Push
-> Amazon EC2 Pull -> Container Run
-> Health Check

## Version 1.4.0

New features:

- Amazon ECS/Fargate deployment
- Application Load Balancer
- DynamoDB shared application state
- Conditional writes with revision checking
- Existing JSON data migration
- Shipping status management
- Order analytics dashboard
- Thirty automated application tests

Deployment:

GitHub -> Jenkins -> Docker Build
-> Container Test -> Amazon ECR
-> ECS Task Definition -> ECS Service
-> ALB Health Check

## Version 1.5.0

New features:

- CloudMart AI product recommendation
- TF-IDF and cosine similarity
- Budget and inventory filtering
- Read-only tool-calling assistant
- Optional Amazon Bedrock integration
- Python FastAPI service
- Multi-service Jenkins CI/CD
- Separate ECR repositories and ECS services
- ALB path-based routing
- Thirty-one Node.js tests
- Twelve Python AI tests

AI API version: 1.0.0

Deployment:

GitHub -> Jenkins -> Node.js and Python Tests
-> Docker Images -> Amazon ECR
-> AI ECS Service -> CloudMart ECS Service
-> Health Checks

