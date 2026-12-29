# QueueWise Pro — Deploy-Ready Full-Stack Project (Security-Free First)

Vibrant, multi-organization queue and token management platform built with **Spring Boot 3.4 + Java 21 + MySQL 8.0 + React 19 + Vite**.

## Key Highlights
- **Security-Free Plug-In Pattern:** No Spring Security, JWT, or BCrypt yet. Uses `TenantContext` + `TenantHeaderInterceptor` (`X-Tenant-Id`, defaulting to `1L`) so security can be plugged in later without rewriting services or controllers.
- **Vibrant Theme & Clean UI:** Dark indigo sidebar, soft lavender/cream surfaces, Electric Indigo + Coral Sunset + Cyan + Mint accents, custom SVG lobby hero illustration, and zero developer/module labels or tour artifacts.
- **Auto-Rotating Relevant Quotes:** Cycles smoothly every 8 seconds on the dashboard with manual dot controls.
- **Deploy Ready:** Includes multi-stage `Dockerfile`, `docker-compose.yml`, `SpaForwardController` for React client routes, and `createDatabaseIfNotExist=true` in `application.properties`.

## Quick Start (Local Development)

### 1. Backend (Port 8082)
Set `DB_PASSWORD` in your shell or secret manager before starting the backend. `DB_USERNAME` defaults to `root`; `DB_URL` can override the local MySQL URL.

PowerShell:
```powershell
$env:DB_PASSWORD = "your-local-mysql-password"
```

```bash
cd backend
mvn spring-boot:run
```
Swagger UI: `http://localhost:8082/swagger-ui.html`

### 2. Frontend (Port 5173)
```bash
cd frontend
npm install
npm run dev
```
App: `http://localhost:5173`

## Quick Start (Docker / Cloud Deployment)
Set `DB_PASSWORD` before running Compose; the same value configures the MySQL root password and the backend connection. For PowerShell:
```powershell
$env:DB_PASSWORD = "your-local-mysql-password"
```

```bash
docker compose up --build
```
Open `http://localhost:8082` (Spring Boot serves both the REST API and the built React frontend).
