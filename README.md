<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/2710835a-76a1-4272-ba2b-0d9e5aaa4b30

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
# Smart Observe
### Secure AIOps-Powered Observability Platform

**Smart Observe** is a privacy-first observability platform designed to monitor infrastructure, networks, applications and security events while keeping sensitive operational data within the customer's environment.

## Problem
Traditional monitoring systems can expose sensitive information when raw logs and telemetry are transferred to centralized platforms. Organizations also struggle with fragmented monitoring, alert fatigue and identifying the root causes of incidents.

## Solution
Smart Observe uses a two-tier architecture:

- **Tier 1 – Local Collector:** Collects telemetry, filters and redacts sensitive information, processes data locally and sends only approved metadata.
- **Tier 2 – Centralized Platform:** Provides infrastructure monitoring, collector management, anomaly detection, incident insights and operational recommendations.

## Key Features
- Privacy-first telemetry processing.
- Real-time infrastructure monitoring.
- Metadata-only data transmission.
- Local buffering and retry mechanisms.
- Egress Proof Panel for transmission auditing.
- Collector health monitoring.
- Anomaly detection and incident intelligence.
- Centralized observability dashboard.

## Technology Stack
- **Collector:** Python, FastAPI, SQLite, psutil
- **Frontend:** React, TypeScript, Vite
- **Visualization:** Recharts
- **Communication:** HTTP APIs

## Architecture

```text
Customer Infrastructure
        |
        v
 Custom Local Collector
        |
        v
 Privacy Filtering
        |
        v
 Approved Metadata
        |
        v
 Centralized Backend
        |
        v
 Smart Observe Dashboard
```

## Project Goal
To make infrastructure monitoring intelligent, secure and privacy-preserving through local-first data processing and AIOps-driven operational insights.

**Core Principle: Monitor Everything. Expose Only What Is Necessary.**

**Hackathon:** CICADA 2026
