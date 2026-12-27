# PG-SSE Real-Time Alerts Starter

> **Zero-polling, ₹0 extra-broker** real-time notification pattern using **PostgreSQL `LISTEN/NOTIFY`**, **Express Server-Sent Events (SSE)**, and a **persistent React Router `<Outlet />` shell**.

Read the full engineering breakdown and production test results on the Yashin Builds blog:  
👉 **[The Notification Bell That Made 240 Requests an Hour](https://yashinbuilds.com/blog/realtime-alerts-postgresql-listen-notify-sse)**

---

## Why This Pattern?

Fixed-interval polling (e.g. every `15s`) sends **240 requests/hour per open tab** (**19,200 requests per 8-hour shift across 10 tabs**) even when zero alerts are created.

With **PostgreSQL `LISTEN/NOTIFY` + SSE**:
- **1 dedicated DB listener connection per Node process** (not per user).
- **Zero extra infrastructure** (no Redis, Pusher, or WebSocket broker needed).
- **Transactional safety:** `NOTIFY` fires only after `COMMIT` (never on rolled-back writes).
- **Personal vs. shared fan-out:** Shared alerts broadcast to all authorized admins; read markers sync only across the acting admin's open tabs.

---

## Architecture

```mermaid
sequenceDiagram
    participant DB as PostgreSQL
    participant API as Node / Express
    participant A as Admin A (2 tabs)
    participant B as Admin B (1 tab)
    API->>DB: LISTEN on a dedicated session
    A->>API: Open authenticated SSE stream
    API-->>A: ready
    A->>API: GET /summary
    DB-->>API: Alert INSERT committed
    API-->>A: event: changed
    API-->>B: event: changed
    A->>API: PUT /mark-read
    DB-->>API: Read marker committed for Admin A
    API-->>A: event: changed (only Admin A's tabs)
```

---

## Repository Structure

```text
pg-sse-realtime-alerts/
├── sql/
│   └── 001_alert_notify_trigger.sql   # AFTER INSERT triggers calling pg_notify
├── backend/
│   ├── alert-hub.ts                   # Single shared pg.Client LISTEN hub + backoff reconnect
│   └── alert-stream.ts                # Express SSE endpoint + 25s heartbeat + RBAC/expiry
├── frontend/
│   ├── useAlertSummary.ts             # EventSource hook + 100ms coalescing + dirty-flag guard
│   └── AppShellLayout.tsx             # Persistent React Router <Outlet /> layout
└── infra/
    └── nginx-sse.conf                 # Reverse proxy config (proxy_buffering off)
```

---

## Production Checklist

1. **Direct / Session DB Connection for `LISTEN`:** If you use PgBouncer in transaction pooling mode, point the dedicated `pg.Client` listener to `DIRECT_URL` (session mode), while Prisma/queries continue using the pooled `DATABASE_URL`.
2. **Subscribe Before Initial Snapshot:** Register the SSE subscriber and send `event: ready` *before* the browser fetches `/summary`, so no commit between snapshot and subscribe is missed.
3. **Disable Proxy Buffering:** Ensure `X-Accel-Buffering: no` and `proxy_buffering off;` are set on your reverse proxy so `: ping` heartbeats arrive immediately every 25s.
4. **Coalesce Bursts & Handle Stale Reads:** Use a 100ms burst window and a `dirty` trailing-fetch flag instead of dropping events while `loading` is true.

---

Built by **[Yashin Builds](https://yashinbuilds.com)** — Custom ERPs, SaaS Platforms & Production Web Systems.
