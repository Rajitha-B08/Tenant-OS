# TenantOS Frontend

React + Vite frontend for the TenantOS multi-tenant platform.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env`
3. `npm run dev`

The app runs at `http://localhost:5173`. For tenant testing use
`http://<tenant>.localhost:5173` (for example `http://acme.localhost:5173`).

## Structure

- `src/api` - axios client and API calls
- `src/components` - reusable UI components
- `src/context` - React contexts (tenant, auth)
- `src/hooks` - custom hooks
- `src/layouts` - page layouts
- `src/pages` - route pages
- `src/styles` - theme and shared styles
- `src/utils` - helper functions