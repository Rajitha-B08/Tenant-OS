# TenantOS Authentication Requirements

## Table of Contents

1. [Project overview](#1-project-overview)
2. [Authentication objectives](#2-authentication-objectives)
3. [User schema design](#3-user-schema-design)
4. [Registration requirements](#4-registration-requirements)
5. [Login requirements](#5-login-requirements)
6. [JWT authentication requirements](#6-jwt-authentication-requirements)
7. [API endpoint specifications](#7-api-endpoint-specifications)
8. [Security requirements](#8-security-requirements)
9. [Error handling requirements](#9-error-handling-requirements)
10. [Acceptance criteria](#10-acceptance-criteria)
11. [Open decisions](#11-open-decisions)

## 1. Project overview

TenantOS is a **multi-tenant SaaS platform**. Several companies (say, ABC Technologies, XYZ Solutions and PQR Systems) share the same application, but each company must behave as if it has the platform entirely to itself.

That single sentence is what makes authentication here harder than in a typical single-tenant app. It isn't enough to ask *"is this person who they claim to be?"* We also have to ask *"which company do they belong to, and can that ever leak into another company's data?"*

**Tech context (assumed from the project setup):** Node.js, Express, MongoDB with Mongoose, JWT for stateless auth.

## 2. Authentication objectives

The auth module must:

- Let users be created inside the correct company (tenant).
- Let users log in securely with email and password.
- Never store or return plain-text passwords or password hashes.
- Identify the current user on every protected request.
- Make cross-tenant access impossible by construction, not by convention.
- Expose a small, stable API that the frontend and the RBAC module can rely on.

**Out of scope for this module:** tenant creation, tenant resolution (owned by Ajay), role/permission definitions (RBAC, Week 2), and refresh tokens / password reset / MFA (future work).

## 3. User schema design

### 3.1 Fields

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | ObjectId | auto | Unique user identifier |
| `name` | String | yes | Full name, trimmed |
| `email` | String | yes | Lower-cased and trimmed before save |
| `password` | String | yes | **Hash only.** Excluded from queries by default (`select: false`) |
| `tenantId` | ObjectId | yes | Reference to the tenant; set by the server, never by the client |
| `role` | String / ObjectId | yes | Placeholder until the RBAC module defines roles; defaults to `Viewer` (lowest privilege) |
| `isActive` | Boolean | yes | Defaults to `true`; `false` blocks login |
| `createdAt` | Date | auto | Mongoose `timestamps` |
| `updatedAt` | Date | auto | Mongoose `timestamps` |

### 3.2 Design decisions

**Email uniqueness is scoped to the tenant, not global.** The index should be a compound one:

```js
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
```

This means `john@example.com` could exist in two different companies. Whether we *want* that is still an open decision (see [Open decisions](#11-open-decisions)), but the compound index is the safer default because it never blocks a legitimate user from joining their employer just because they used the same address elsewhere.

**Passwords are hashed, always.** The `password` field holds a bcrypt or Argon2id hash. It is hidden from queries by default so it can't leak by accident through a careless `User.find()`.

**`tenantId` is never trusted from the request body.** Allowing a client to send their own `tenantId` is how cross-tenant account creation happens. The value comes from the tenant middleware.

**`role` is deliberately loose for now.** The RBAC module is a Week 2 deliverable. Until then, the field exists so the schema doesn't need a migration later, and new users get the lowest-privilege default.

### 3.3 Implementation reference

The schema above is implemented in `backend/src/models/User.js` (Day 2). Password hashing lives in `backend/src/utils/password.js` and exposes `hashPassword`, `comparePassword` and `dummyCompare`.

## 4. Registration requirements

### 4.1 Flow

```mermaid
flowchart TD
    A[Client sends name, email, password] --> B[Tenant middleware resolves tenant]
    B --> C{Input valid?}
    C -- No --> X1[400 Validation error]
    C -- Yes --> D{Email already used in this tenant?}
    D -- Yes --> X2[409 Conflict]
    D -- No --> E[Hash password: bcrypt / Argon2id]
    E --> F[Save user with tenantId + default role]
    F --> G[201 Created, return safe user object]
```

### 4.2 Requirements

| ID | Requirement |
| --- | --- |
| REG-01 | The user must provide `name`, `email` and `password`. |
| REG-02 | All fields must be validated (presence, type, email format, password rules). |
| REG-03 | Duplicate emails within the same tenant must be rejected. |
| REG-04 | The password must be hashed before it touches the database. |
| REG-05 | The user must be attached to the tenant resolved by the server, not one supplied by the client. |
| REG-06 | Invalid requests must return clear, consistent error responses. |
| REG-07 | A registering user must not be able to choose their own role; they receive the default role. |

### 4.3 Password rules (proposed)

- Minimum 8 characters (12 recommended). Maximum 72 bytes, because bcrypt ignores anything beyond that (also limits hashing-based denial of service).
- Reject extremely common passwords where practical.
- Do not silently trim or alter the password.

> ⚠️ **Open architectural question:** do companies allow *open* employee self-registration, or is it *invite-only* via an administrator? This changes who may call `/register`. See [Open decisions](#11-open-decisions).

## 5. Login requirements

### 5.1 Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant T as Tenant middleware
    participant A as Auth service
    participant DB as MongoDB

    C->>T: POST /api/auth/login (email, password)
    T->>A: request + resolved tenant
    A->>DB: find user by {tenantId, email} (+password hash)
    DB-->>A: user or null
    A->>A: verify password hash (even on miss, to keep timing consistent)
    A->>A: check isActive
    A-->>C: 200 + JWT  /  401 generic error  /  403 inactive
```

### 5.2 Requirements

| ID | Requirement |
| --- | --- |
| LOG-01 | The user must provide an email and password. |
| LOG-02 | The lookup must be scoped to the resolved tenant. |
| LOG-03 | The password must be verified against the stored hash using the library's constant-time compare. |
| LOG-04 | Inactive accounts must not be able to log in. |
| LOG-05 | A successful login must return a signed JWT. |
| LOG-06 | Failed logins must return a generic error that doesn't reveal whether the email exists. |

**A small but important detail:** when the email isn't found, we should still perform a dummy hash comparison. Otherwise an attacker can tell "unknown email" from "wrong password" by measuring response time, which quietly defeats LOG-06.

## 6. JWT authentication requirements

After login, the backend hands the client a signed token. On every later request the client sends it back, and the server uses it to know who is calling.

### 6.1 Illustrative payload

```json
{
  "sub": "user123",
  "tenantId": "tenant456",
  "role": "Manager",
  "iat": 1765000000,
  "exp": 1765003600
}
```

*This is an example, not a real token.*

### 6.2 Requirements

| ID | Requirement |
| --- | --- |
| JWT-01 | Tokens must be signed with a strong secret (or private key) loaded from environment variables. |
| JWT-02 | Every token must have an expiry (`exp`). Proposed default: short-lived (e.g. 15–60 minutes). |
| JWT-03 | The server must verify the signature and expiry on every protected request. |
| JWT-04 | The `tenantId` inside the token must match the tenant resolved for the current request; mismatches are rejected. |
| JWT-05 | The payload must never contain passwords, hashes or other sensitive data. |
| JWT-06 | The signing algorithm must be pinned explicitly on verify (e.g. `HS256`) so `alg: none` or algorithm-swap tricks are rejected. |
| JWT-07 | Tokens must carry an issuer (`tenantos`) that is checked on verify. |
| JWT-08 | A token whose `sub` or `tenantId` is missing or malformed must be rejected. |

### 6.3 Tenant binding (Day 8)

A token is only valid for the tenant that issued it:

1. The token carries `tenantId`; the request's tenant is resolved separately by the tenant middleware (hostname-based).
2. The two must be identical, otherwise the request is rejected with `403 TENANT_MISMATCH` and a `[security]` log entry is written.
3. The user is then loaded **from that tenant's data only**:
   - `TENANT_DB_MODE=shared`: one database, every query scoped by `tenantId`.
   - `TENANT_DB_MODE=per-tenant`: the `User` model is bound to the tenant's own database connection.
4. The system fails closed: in per-tenant mode a missing tenant connection is an error, never a fallback to another database.

### 6.4 Roadmap

| Day | Work |
| --- | --- |
| Day 4 | JWT generation |
| Day 5 | JWT verification middleware |
| Day 8 | Tenant-bound JWT validation |

## 7. API endpoint specifications

Base path: `/api/auth`

| Method | Endpoint | Auth required | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | No (see open decisions) | Create a user in the current tenant |
| POST | `/api/auth/login` | No | Authenticate and receive a JWT |
| GET | `/api/auth/me` | Yes (Bearer JWT) | Return the current authenticated user |

> `GET /api/auth/me` is a design recommendation rather than an explicit Day 1 planner item. It's cheap to build and the frontend will almost certainly need it.

### 7.1 `POST /api/auth/register`

**Request**

```json
{
  "name": "John",
  "email": "john@example.com",
  "password": "ExamplePassword123"
}
```

**Success: `201 Created`**

```json
{
  "message": "Account created successfully",
  "user": {
    "id": "665f1c2e9b1e8a0012a4c111",
    "name": "John",
    "email": "john@example.com",
    "role": "Viewer",
    "tenantId": "665f1b0a9b1e8a0012a4c001",
    "isActive": true,
    "createdAt": "2026-12-10T08:30:00.000Z"
  }
}
```

**Errors**

| Status | When |
| --- | --- |
| 400 | Missing or malformed fields, weak password |
| 409 | Email already registered in this tenant |
| 404 / 400 | Tenant could not be resolved (exact code to agree with Ajay) |
| 500 | Unexpected server error |

### 7.2 `POST /api/auth/login`

**Request**

```json
{
  "email": "john@example.com",
  "password": "ExamplePassword123"
}
```

**Success: `200 OK`**

```json
{
  "message": "Login successful",
  "token": "<jwt>",
  "user": {
    "id": "665f1c2e9b1e8a0012a4c111",
    "name": "John",
    "email": "john@example.com",
    "role": "Viewer"
  }
}
```

**Errors**

| Status | When |
| --- | --- |
| 400 | Missing email or password |
| 401 | Invalid credentials (generic message, same for unknown email and wrong password) |
| 403 | Credentials correct but the account is inactive |
| 500 | Unexpected server error |

### 7.3 `GET /api/auth/me`

**Header:** `Authorization: Bearer <jwt>`

**Success: `200 OK`**

```json
{
  "user": {
    "id": "665f1c2e9b1e8a0012a4c111",
    "name": "John",
    "email": "john@example.com",
    "role": "Viewer",
    "tenantId": "665f1b0a9b1e8a0012a4c001"
  }
}
```

**Errors**

| Status | When |
| --- | --- |
| 401 | Missing, malformed, expired or invalid token |
| 403 | Token tenant doesn't match the request tenant, or the account is now inactive |

## 8. Security requirements

| ID | Requirement |
| --- | --- |
| SEC-01 | Never store plain-text passwords. |
| SEC-02 | Hash passwords with bcrypt (cost ≥ 12) or Argon2id. |
| SEC-03 | Never include password hashes in any API response or log line. |
| SEC-04 | Validate and sanitise all incoming data. |
| SEC-05 | Protect private endpoints with JWT verification middleware. |
| SEC-06 | Prevent cross-tenant access at every layer (query scoping + token check). |
| SEC-07 | Keep JWT secrets and other credentials in environment variables, never in the repo. |
| SEC-08 | Return generic login errors so the API doesn't reveal which emails exist. |
| SEC-09 | Apply rate limiting to `/login` and `/register` to slow brute-force attempts. |
| SEC-10 | Enforce HTTPS in any non-local environment. |

**A known trade-off worth being honest about:** SEC-08 asks for generic errors on login, but returning `409` on registration for a duplicate email *does* reveal that the email exists in that tenant. This is common and usually acceptable (it's needed for good UX), especially if registration is invite-only or rate-limited. We should consciously accept it rather than discover it later.

## 9. Error handling requirements

All errors should share one predictable shape so the frontend can handle them generically:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Email format is invalid",
    "details": [{ "field": "email", "issue": "invalid_format" }]
  }
}
```

| Rule | Detail |
| --- | --- |
| Consistent shape | Same JSON structure for every error. |
| Correct status codes | 400 validation, 401 unauthenticated, 403 forbidden, 409 conflict, 500 server. |
| No internal leaks | No stack traces, query details or hash values in responses. |
| Safe logging | Log the error server-side with a request ID; never log passwords or tokens. |
| Generic auth messages | Login failures never say which part was wrong. |

## 10. Acceptance criteria

This design is "done" when:

- [ ] The User schema fields and indexes are agreed with the team.
- [ ] Registration and login workflows are documented and match the requirement IDs above.
- [ ] JWT claims, expiry and verification rules are defined.
- [ ] All three endpoints have documented request, success and error shapes.
- [ ] Security requirements SEC-01 to SEC-10 are reviewed.
- [ ] The open decisions below are answered by Ajay and Abhishek.
- [ ] This file is committed to `docs/authentication-requirements.md`.

## 11. Open decisions

These need a conversation before implementation starts, because each one changes the schema or the API.

| # | Question | Owner | Why it matters |
| --- | --- | --- | --- |
| 1 | How does the auth module receive the tenant ID? Does Ajay's tenant middleware always run *before* auth routes? | Ajay | Determines how `tenantId` is attached to every auth request. |
| 2 | Are users stored in a **shared database** (with `tenantId` on each document) or in **separate per-tenant databases**? | Ajay | Changes the schema, the indexes and how queries are scoped. |
| 3 | What request/response formats does the frontend expect for register and login? | Abhishek | Locks the contract so the UI and API don't drift. |
| 4 | Is registration **open** or **invite-only**? | Team | Decides who may call `/register` and who can create admins. |
| 5 | Can the same email exist in multiple tenants? | Team | Affects the unique index and the login lookup. |

### Document history

| Version | Change |
| --- | --- |
| 0.1 | Initial design: schema, registration, login, JWT, endpoints, security |