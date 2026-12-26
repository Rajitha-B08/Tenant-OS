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
11. [Decisions and open items](#11-decisions-and-open-items)
12. [Known issues](#12-known-issues)

## 1. Project overview

TenantOS is a **multi-tenant SaaS platform**. Several companies share the same application, but each company must behave as if it has the platform entirely to itself.

That is what makes authentication here harder than in a single-tenant app. It is not enough to ask *"is this person who they claim to be?"* We also have to ask *"which company do they belong to, and can that ever leak into another company's data?"*

**Technology:** Node.js (ES modules), Express 5, MongoDB with Mongoose 9, JWT for stateless authentication, bcrypt for passwords.

**How a request reaches the auth module**

1. The browser opens `acme.localhost:5173`. The frontend reads the subdomain (`acme`) and sends `X-Tenant: acme` with every API call.
2. The platform's tenant resolver (`resolveTenant`) looks the tenant up in the registry, refuses unknown, suspended or still-provisioning tenants, and sets `req.tenant` (`tenantId`, `slug`, `name`, `status`, `databaseName`, `branding`).
3. The auth module takes the tenant **only** from `req.tenant`, opens that tenant's own database (one database per tenant) and works inside it.

## 2. Authentication objectives

The auth module must:

- Create users inside the correct company (tenant).
- Let users log in securely with email and password.
- Never store or return plain-text passwords or password hashes.
- Identify the current user on every protected request.
- Make cross-tenant access impossible by construction, not by convention.
- Expose a small, stable API that the frontend and the RBAC module rely on.

**Owned by others:** tenant creation, tenant resolution and tenant database connections (Ajay).
**Future work:** refresh tokens, password reset, invitations, multi-factor authentication, rate limiting.

## 3. User schema design

### 3.1 Fields

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | ObjectId | auto | Unique user identifier |
| `name` | String | yes | Full name, trimmed, 2 to 100 characters |
| `email` | String | yes | Lower-cased and trimmed before save |
| `password` | String | yes | **Hash only.** Excluded from queries by default (`select: false`) |
| `tenantId` | String | yes | The registry's id, `tn_` plus 24 hex characters. Set by the server from `req.tenant.tenantId`, never by the client. **Immutable** after creation. |
| `roleId` | ObjectId | yes | References the tenant's `Role`. New users get the tenant's default role (Viewer). |
| `isActive` | Boolean | yes | Defaults to `true`; `false` blocks login and every request |
| `createdAt`, `updatedAt` | Date | auto | Mongoose `timestamps` |

### 3.2 Design decisions

**Users live in the tenant's own database.** Each tenant has its own MongoDB database (`tenant_` plus 24 hex characters). The `User` model is built per tenant connection (`utils/tenantModels.js`), so a request for tenant A can only reach tenant A's collections. There is deliberately **no fallback** to a default or shared database.

**`tenantId` is a string, not an ObjectId.** The tenant registry owns the id and its format (`TENANT_ID_PATTERN`). The field is still stored on every user and role: it ties users and tokens to a tenant and gives a second layer of protection, because every query also filters by `tenantId`.

**Email uniqueness is scoped to the tenant.** The index is `{ tenantId: 1, email: 1 }`, unique. The same address can exist in two companies. (With one database per tenant this is naturally true; the compound index keeps the rule explicit.)

**Indexes are built before first use.** `getTenantModels()` waits for the unique indexes once per connection, and tenant provisioning builds them when a tenant is created.

**Passwords are hashed, always.** bcrypt, cost 12 by default (`BCRYPT_SALT_ROUNDS`, 4 to 15). The hash is hidden from queries by default.

**`tenantId`, role and status are never trusted from the request body.** Validators whitelist `name`, `email` and `password`, and the controllers read nothing else.

### 3.3 Implementation reference

| Concern | File |
| --- | --- |
| Schemas | `backend/src/models/User.js`, `Role.js` (schemas only) |
| Per-tenant models | `backend/src/utils/tenantModels.js` |
| Password hashing | `backend/src/utils/password.js` (`hashPassword`, `comparePassword`, `dummyCompare`) |
| Tokens | `backend/src/utils/jwt.js` |

## 4. Registration requirements

### 4.1 Flow

```mermaid
flowchart TD
    A[Client sends name, email, password + X-Tenant] --> B[resolveTenant: req.tenant]
    B --> P{Self-registration allowed?}
    P -- No --> X0[403 REGISTRATION_DISABLED]
    P -- Yes --> C{Input valid?}
    C -- No --> X1[400 VALIDATION_ERROR]
    C -- Yes --> D{Email already used in this tenant?}
    D -- Yes --> X2[409 EMAIL_ALREADY_EXISTS]
    D -- No --> E[Hash password with bcrypt]
    E --> F[Save user with tenantId + default role]
    F --> G[201 Created, safe user object]
```

### 4.2 Requirements

| ID | Requirement |
| --- | --- |
| REG-01 | The user must provide `name`, `email` and `password`. |
| REG-02 | All fields are validated (presence, type, email format, password rules). |
| REG-03 | Duplicate emails within the same tenant are rejected (409), including when two requests race. |
| REG-04 | The password is hashed before it touches the database. |
| REG-05 | The user is attached to the tenant resolved by the server, never one supplied by the client. |
| REG-06 | Invalid requests return clear, consistent error responses. |
| REG-07 | A registering user cannot choose a role; they receive the tenant's default role. |
| REG-08 | Self-registration can be switched off: `ALLOW_SELF_REGISTRATION=true/false`. If unset, it is **on** in development and **off** in production. |

**Why REG-08 matters:** the default Viewer role includes `users:read`. Open registration would let anyone who knows a company's web address create an account that can see its employee list.

### 4.3 Password rules

- At least 8 characters.
- At most 72 bytes (bcrypt ignores anything beyond that).
- The password is never trimmed or altered.
- Rejecting very common passwords is not implemented yet.

### 4.4 The first administrator

A new tenant has no users. Its first Admin is created by a trusted, server-side route, not by self-registration:

`POST /api/v1/auth/bootstrap-admin`, protected by the **platform key** (`X-Platform-Key`) plus the tenant header.

| ID | Requirement |
| --- | --- |
| ADM-01 | Only a holder of the platform key can create a tenant's first Admin. |
| ADM-02 | It works only while the tenant has **no** Admin. Any existing Admin, active or not, makes it answer `409 ADMIN_ALREADY_EXISTS`. |
| ADM-03 | It seeds the default roles first, so a brand-new tenant works. |
| ADM-04 | Each creation is written to the server log as `[audit] tenant admin created`. |

## 5. Login requirements

### 5.1 Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant T as resolveTenant
    participant A as Auth controller
    participant DB as Tenant database

    C->>T: POST /api/v1/auth/login (X-Tenant, email, password)
    T->>A: request + req.tenant
    A->>DB: find user by {tenantId, email} (+password hash)
    DB-->>A: user or null
    A->>A: compare hash (a dummy compare when the user is missing)
    A->>A: check isActive, load the user's role
    A-->>C: 200 + JWT  /  401 generic error  /  403 inactive
```

### 5.2 Requirements

| ID | Requirement |
| --- | --- |
| LOG-01 | The user must provide an email and password. |
| LOG-02 | The lookup is scoped to the resolved tenant (its own database and `tenantId`). |
| LOG-03 | The password is verified with bcrypt's constant-time compare. |
| LOG-04 | Inactive accounts cannot log in, and this is only revealed after the correct password. |
| LOG-05 | A successful login returns a signed JWT. |
| LOG-06 | Failed logins return one generic error that does not reveal whether the email exists. |
| LOG-07 | A user whose role no longer exists cannot log in (`403 NO_ROLE`). |

When the email is not found, a dummy hash comparison still runs, so response time does not reveal which emails exist.

## 6. JWT authentication requirements

After login, the backend hands the client a signed token. On every later request the client sends it back, and the server uses it to know who is calling.

### 6.1 Payload

```json
{
  "sub": "665f1c2e9b1e8a0012a4c111",
  "tenantId": "tn_0123456789abcdef01234567",
  "role": "Manager",
  "iss": "tenantos",
  "iat": 1765000000,
  "exp": 1765003600
}
```

*This is an example, not a real token. The `role` claim is only a display name. Authorization never trusts it.*

### 6.2 Requirements

| ID | Requirement |
| --- | --- |
| JWT-01 | Tokens are signed with `JWT_SECRET` (at least 32 characters), loaded from the validated platform config, never from the repo. |
| JWT-02 | Every token expires. The lifetime is `JWT_EXPIRES_IN` (the platform default is `15m`; `1h` is a sensible development value until refresh tokens exist). |
| JWT-03 | The signature and expiry are verified on every protected request. |
| JWT-04 | The token's `tenantId` must equal the tenant resolved for the current request. |
| JWT-05 | The payload never contains passwords, hashes or other sensitive data. |
| JWT-06 | The algorithm is pinned to `HS256` on verify, so `alg: none` and algorithm-swap tricks are rejected. |
| JWT-07 | Tokens carry the issuer `tenantos`, which is checked on verify. |
| JWT-08 | A token whose `sub` is not an ObjectId, or whose `tenantId` does not match the tenant id format, is rejected before any database query. |

### 6.3 Tenant binding

A token is only valid for the tenant that issued it:

1. The token carries `tenantId`. The request's tenant is resolved separately by `resolveTenant` from `X-Tenant`.
2. The two must be identical. Otherwise: `403 TENANT_MISMATCH`, plus a `[security] tenant mismatch` log entry.
3. The user is then loaded from **that tenant's database only**, filtered by `tenantId`, and their role is loaded the same way.
4. Role and permissions come from the database on every request, so a role change or a deactivation takes effect immediately.
5. The system **fails closed**: if no tenant connection can be obtained, the request fails; it never falls back to another database.

`X-Tenant` is supplied by the client, so it is not trusted by itself. The resolver checks it against the registry, and the token binding above stops a valid token from being used against another company.

## 7. API endpoint specifications

**Base path:** `/api/v1/auth`. Every route runs behind `resolveTenant`.

**Headers**

| Header | Used for |
| --- | --- |
| `X-Tenant: <slug>` | All auth routes (which company) |
| `Authorization: Bearer <jwt>` | Protected routes (`/me`, and the RBAC routes) |
| `X-Platform-Key: <key>` | `/bootstrap-admin` only |

**Response shapes** (same as the rest of the platform)

```json
{ "success": true, "data": { }, "requestId": "req_..." }
{ "success": false, "error": { "code": "…", "message": "…", "details": [] }, "requestId": "req_..." }
```

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | None (can be switched off) | Create a user in the current tenant |
| POST | `/api/v1/auth/login` | None | Authenticate and receive a JWT |
| GET | `/api/v1/auth/me` | Bearer JWT | Current user with role and permissions |
| POST | `/api/v1/auth/bootstrap-admin` | Platform key | Create the tenant's first Admin |

### 7.1 `POST /api/v1/auth/register`

**Request**

```json
{ "name": "John", "email": "john@example.com", "password": "ExamplePassword123" }
```

**Success: `201`**

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "665f1c2e9b1e8a0012a4c111",
      "name": "John",
      "email": "john@example.com",
      "role": "Viewer",
      "tenantId": "tn_0123456789abcdef01234567",
      "isActive": true,
      "createdAt": "2026-12-10T08:30:00.000Z"
    }
  },
  "requestId": "req_..."
}
```

**Errors**

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Missing or malformed fields, weak password (with `details`) |
| 403 | `REGISTRATION_DISABLED` | Self-registration is switched off |
| 409 | `EMAIL_ALREADY_EXISTS` | Email already registered in this tenant |
| 400, 403, 404, 503 | tenant codes | Missing, unknown, suspended or not-ready tenant (from the resolver) |

### 7.2 `POST /api/v1/auth/login`

**Request**

```json
{ "email": "john@example.com", "password": "ExamplePassword123" }
```

**Success: `200`**

```json
{
  "success": true,
  "data": {
    "token": "<jwt>",
    "user": { "id": "665f1c2e9b1e8a0012a4c111", "name": "John", "email": "john@example.com", "role": "Viewer" }
  },
  "requestId": "req_..."
}
```

**Errors**

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Missing email or password |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password (identical answer) |
| 403 | `ACCOUNT_INACTIVE` | Password correct, account deactivated |
| 403 | `NO_ROLE` | The user's role no longer exists |

### 7.3 `GET /api/v1/auth/me`

**Header:** `Authorization: Bearer <jwt>`

**Success: `200`**

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "665f1c2e9b1e8a0012a4c111",
      "name": "John",
      "email": "john@example.com",
      "role": "Viewer",
      "tenantId": "tn_0123456789abcdef01234567",
      "permissions": ["dashboard:view", "users:read", "usage:read"]
    }
  },
  "requestId": "req_..."
}
```

**Errors**

| Status | Code | When |
| --- | --- | --- |
| 401 | `AUTH_REQUIRED` | No bearer token |
| 401 | `INVALID_TOKEN` | Malformed, wrongly signed, wrong issuer, bad ids, or the user no longer exists |
| 401 | `TOKEN_EXPIRED` | Token past its expiry |
| 403 | `TENANT_MISMATCH` | Token belongs to another tenant |
| 403 | `ACCOUNT_INACTIVE` | The account was deactivated |
| 403 | `NO_ROLE` | The user's role no longer exists |

### 7.4 `POST /api/v1/auth/bootstrap-admin`

**Headers:** `X-Tenant: <slug>` and `X-Platform-Key: <key>`

**Request:** same fields as register (`name`, `email`, `password`).

**Success: `201`** with the same shape as register, `role` being `Admin`.

**Errors**

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Missing or malformed fields |
| 401 | `UNAUTHORIZED` | Missing or wrong platform key |
| 409 | `ADMIN_ALREADY_EXISTS` | The tenant already has an Admin |
| 409 | `EMAIL_ALREADY_EXISTS` | The email is already registered in this tenant |
| 503 | `PLATFORM_AUTH_NOT_CONFIGURED` | `PLATFORM_ADMIN_KEY` is not set on the server |

## 8. Security requirements

| ID | Requirement | Status |
| --- | --- | --- |
| SEC-01 | Never store plain-text passwords. | Done |
| SEC-02 | Hash passwords with bcrypt (cost 12 by default). | Done |
| SEC-03 | Never include password hashes in responses or logs. | Done |
| SEC-04 | Validate all incoming data; whitelist accepted fields. | Done |
| SEC-05 | Protect private endpoints with token verification. | Done |
| SEC-06 | Prevent cross-tenant access at every layer: tenant database, `tenantId` filter, token binding. | Done |
| SEC-07 | Keep secrets in environment variables, never in the repo. | Done |
| SEC-08 | Generic login errors. | Done (see trade-off below) |
| SEC-09 | Rate limiting on `/login`, `/register` and `/bootstrap-admin`. | **Not done** |
| SEC-10 | HTTPS in any non-local environment. | Deployment task |
| SEC-11 | Fail closed: no tenant connection means no answer from any other database. | Done |
| SEC-12 | The first-Admin route needs the platform key and works once only. | Done |
| SEC-13 | Open registration is off by default in production. | Done |

**A trade-off we accept:** SEC-08 asks for generic login errors, but `409 EMAIL_ALREADY_EXISTS` on registration does reveal that an email exists in that tenant. That is needed for usable sign-up, and the risk shrinks once registration is invitation-only or rate-limited.

## 9. Error handling requirements

All errors share one shape so the frontend can handle them generically:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid registration data",
    "details": [{ "field": "email", "issue": "invalid_format" }]
  },
  "requestId": "req_..."
}
```

| Rule | Detail |
| --- | --- |
| Consistent shape | The same JSON structure for every error, including the platform's own. |
| Correct status codes | 400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 5xx server. |
| Expected problems | Answered by the auth module with a specific code. |
| Everything else | Passed to the platform error handler, which logs it with the request id and answers with a generic 500. |
| No internal leaks | No stack traces, query details or hashes in responses. |
| Safe logging | Never log passwords, request bodies or tokens. |
| Generic auth messages | Login failures never say which part was wrong. |

## 10. Acceptance criteria

| Criterion | Status |
| --- | --- |
| User schema and indexes defined | Done |
| Registration and login match the requirement ids | Done |
| JWT claims, expiry, issuer and tenant binding defined and enforced | Done |
| All endpoints documented with request, success and error shapes | Done |
| Security requirements reviewed | Done, SEC-09 open |
| Automated tests for validators, controllers, middleware, tenant isolation and routes | Done (run with `node --test`) |
| Checked against a real MongoDB and the running server | **Pending** (manual steps in the integration guide) |

## 11. Decisions and open items

**Decided**

| # | Question | Decision |
| --- | --- | --- |
| 1 | How does auth receive the tenant? | From `req.tenant`, set by `resolveTenant` from `X-Tenant`. |
| 2 | Shared database or one per tenant? | One database per tenant. Shared mode was removed. |
| 3 | Tenant id type | String (`tn_` + 24 hex), validated with the registry's pattern. |
| 4 | Response format | The platform envelope `{ success, data, requestId }`. |
| 5 | Open or invite-only registration? | Open only in development by default; closed in production unless enabled. |
| 6 | Who creates the first Admin? | The platform-key-protected bootstrap route. |
| 7 | Can the same email exist in several tenants? | Yes. |

**Still open**

| # | Item | Owner |
| --- | --- | --- |
| A | Refresh tokens or longer sessions (the default token life is 15 minutes) | Team |
| B | Where the browser keeps the token (currently `localStorage`; an httpOnly cookie is safer against XSS) | Rajitha and Abhishek |
| C | Rate limiting (SEC-09) | Rajitha |
| D | Password reset and invitations | Team |
| E | Rejecting very common passwords | Rajitha |

## 12. Known issues

- **Platform bug, not in the auth module:** `getTenantConnection()` in `services/tenantConnection.service.js` removes its in-flight entry in a `finally` block *before* it stores the promise, when the connector fails immediately (for example `getMasterConnection()` throwing "has not been initialised"). The failed promise then stays stored, and every later request for that tenant gets the same failure until the server restarts. A failure that arrives a moment later is handled correctly. This is covered by a test marked `todo` in `tests/tenant-isolation.test.js`; the fix is to store the promise first and delete the entry afterwards, for example with `createPromise.finally(...)`.

### Document history

| Version | Change |
| --- | --- |
| 0.1 | Initial design: schema, registration, login, JWT, endpoints, security |
| 1.0 | Integrated with the platform: `/api/v1`, `X-Tenant`, `req.tenant`, string tenant ids, one database per tenant, platform response envelope, first-Admin bootstrap, registration policy |