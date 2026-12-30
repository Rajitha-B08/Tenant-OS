# Frontend manual test checklist

Tested in Chrome against a local mock of the backend API (same response shapes as the real one).
Test account: demo@acme.com. Tenants used: acme, globex, initech, badcolor, badlogo, brokenlogo.

## Tenant switching

| # | Test | Expected | Result |
|---|------|----------|--------|
| 1 | Open acme.localhost:5173 without a session | Redirected to /login | |
| 2 | Log in on acme | Dashboard opens, sidebar shows the allowed links | |
| 3 | Switch from acme to globex in the topbar | Globex login page opens, globex branding is used | |
| 4 | Log in on globex, then switch back to acme | Acme dashboard opens, session is still active | |
| 5 | Switch to an invalid name (ab, www) | Error message, no redirect | |
| 6 | Switch to a workspace that does not exist | "Workspace does not exist" screen with a link to choose another | |

## Dashboard and data

| # | Test | Expected | Result |
|---|------|----------|--------|
| 7 | Open Employees on acme and on globex | Each tenant shows only its own employees | |
| 8 | Add an employee | Success message, employee appears in the list | |
| 9 | Log out | Redirected to /login, dashboard is no longer reachable | |

## Dynamic branding

| # | Test | Expected | Result |
|---|------|----------|--------|
| 10 | acme and globex | Different colour, logo and company name from the same code | |
| 11 | Light brand colour (initech) | Text stays readable (dark text) | |
| 12 | Invalid colour (badcolor) | Falls back to the default colour | |
| 13 | Unsafe or broken logo URL (badlogo, brokenlogo) | Company initials are shown instead | |
| 14 | Browser tab title | Shows the company name | |

## Error states

| # | Test | Expected | Result |
|---|------|----------|--------|
| 15 | Suspended tenant | Suspended message, no retry button | |
| 16 | Tenant still being set up | Message with a Try again button | |
| 17 | Backend not running | "Cannot reach the server" message with Try again | |