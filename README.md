# CloudMart — AI & Cloud Technology Store

Node.js 웹 서비스와 Python FastAPI 기반 AI 추천·어시스턴트 서비스를 통합 운영하며, **Jenkins Multibranch Pipeline을 통해 테스트·컨테이너 빌드·품질 게이트·승인 배포·롤백까지 자동화한 멀티서비스 CI/CD 프로젝트**입니다.

---

## 1. 아키텍처 및 CI/CD 흐름

```text
GitHub (develop / main)
   │  Push / PR Merge (Webhook)
   ▼
Jenkins Multibranch Pipeline
   ├─ [CI]  Checkout → Install → Node.js Test(31) & Python Test(12) → Build
   ├─ [Container] Docker Build (Web / AI) → Container Smoke Test → Quality Gate
   └─ [CD - main] Amazon ECR Push (Digest) → Production Approval
                  → Release Snapshot → Amazon ECS/Fargate Deploy → ALB Health Check
