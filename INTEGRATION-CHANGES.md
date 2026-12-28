# TenantOS integration changes (audit of uploaded source)

This package is based on the uploaded `Tenant-OS-Rajitha.zip` and contains the following integration updates.

## Frontend
- Mounted the existing Register page at `/register`.
- Protected dashboard routes with the existing `ProtectedRoute`.
- Added permission checks to Dashboard, Employees, and Settings routes.
- Filtered sidebar navigation using the authenticated user's permissions.
- Added the signed-in user's identity and a working logout action to the top bar.
- Replaced the placeholder Settings page with the existing TenantSettings screen.
- Added tenant metadata refresh after a successful settings save.
- Kept the company name read-only because the backend contract only supports branding updates.

## Backend
- Moved role/user-role route mounting after shared request middleware (request ID, CORS, security, body parsing).
- Added `PUT /api/v1/tenants/current/branding`, guarded by tenant resolution, authentication, and `settings:update`.
- Reused the existing `setTenantBranding` service and its server-side validation.
- Added a `tenant.branding.updated` audit action and actor ID to the tenant event schema.

## Verification status
- `node --check` passed for the changed backend JavaScript files.
- Frontend `npm ci` did not complete within the available time; frontend lint/build were not run.
- Backend dependencies were not installed in this working copy; backend tests were not run.
- MongoDB-backed integration and browser testing remain outstanding.

## Known remaining implementation gaps in the uploaded project
- Role API currently supports listing roles and assigning a role only. Custom role create/update/delete and a permissions catalogue endpoint are not present in this package.
- Employees page is still a placeholder; employee listing/invitation UI is not connected.
- Branding currently accepts a logo URL, not a file upload.
- Company name editing is not supported by the current settings API.
