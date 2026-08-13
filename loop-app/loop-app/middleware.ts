export { default } from "next-auth/middleware";

// Protect everything under /dashboard and /api/feedback, /api/themes, /api/ask-loop, /api/reports
// Fine-grained role + workspace checks still happen per-route via lib/rbac.ts (defense in depth).
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/feedback/:path*",
    "/api/feedback/:path*",
    "/api/themes/:path*",
    "/api/ask-loop/:path*",
    "/api/reports/:path*",
    "/api/workspaces/:path*",
  ],
};
