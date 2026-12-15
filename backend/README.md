
## Health and error handling

- `GET /health` is a liveness check. It confirms the process is running.
- `GET /ready` is a readiness check. It returns 200 when all registered dependencies are reachable, or 503 if any is down.
- Every response includes a `requestId`, also sent in the `X-Request-Id` header.
- Errors use one format: `{ "success": false, "error": { "code", "message" }, "requestId" }`.
- Dependencies register a check with `registerReadinessCheck(name, fn)` from `src/services/health.service.js`.
- Run tests with `npm test`.
