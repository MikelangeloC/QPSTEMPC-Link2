# QPSTEMPC LINK — Internal API Documentation

All protected endpoints require `Authorization: Bearer <session_token>` and return structured JSON errors `{ error, code, details? }`. Live route catalog is also exposed at `GET /api/docs`.

## Public Endpoints
- `GET /api/health` — Database integrity & service health (`200 ok` / `503 degraded`)
- `GET /api/auth/bootstrap-status` — Initial setup check (`needsInitialSetup`, `requiresBootstrapPasscode`)
- `POST /api/auth/bootstrap` — One-time initial `sys_admin` creation (locked after first claim)
- `POST /api/auth/login` — Credential login (returns `{ token }` or `{ mfaRequired: true, challengeToken }`)
- `POST /api/auth/mfa/verify` — Completes TOTP or single-use backup code login challenge
- `POST /api/auth/recovery/request` — Logs recovery request and reports SMTP availability
- `POST /api/auth/recovery/reset` — Applies recovery token, rotates password, revokes active sessions

## Authenticated Endpoints
- **Profile & Security (`/api/auth`)**: `GET /me`, `PATCH /me/profile`, `POST /change-password`, `POST /mfa/setup`, `POST /mfa/enable`, `POST /mfa/disable`, `GET /sessions`, `DELETE /sessions/:id`, `GET /login-history`, `PUT /preferences`, `GET /navigation-state`, `POST /favorites`, `POST /recent-pages`, `POST /logout`
- **Dashboard (`/api/dashboard`)**: `GET /`, `POST /announcements`
- **Organization (`/api/org`)**: `GET/POST /departments`, `PATCH /departments/:id`, `GET/POST /positions`, `GET /employees`, `GET /employees/:id`, `POST /employees/:id/assignments`, `GET /chart`, `GET /search`
- **Tasks (`/api/tasks`)**: `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/verify`, `POST /:id/escalate`, `POST /:id/checklists`, `PATCH /:id/checklists/:itemId`, `POST /:id/comments`
- **Departments (`/api/departments`)**: `GET /:id/workspace`, `POST /:id/records`, `PATCH /:deptId/records/:recordId`, `POST /supplies/items`, `POST /supplies/movements`, `POST /mis/assets`, `PATCH /mis/assets/:assetId`, `POST /maintenance/equipment`
- **Requests (`/api/requests`)**: `GET/POST /`, `GET /:id`, `POST /:id/transition`, `POST /:id/comments`
- **Research (`/api/research`)**: `GET/POST /`, `GET/PATCH /:id`, `POST /:id/surveys`, `POST /surveys/:surveyId/responses`, `POST /:id/surveys/:surveyId/materialize-dataset`, `POST /:id/datasets/upload`, `POST /:id/datasets/json`
- **Projects (`/api/projects`)**: `GET/POST /`, `GET/PATCH /:id`, `POST /:id/milestones`, `PATCH /:id/milestones/:milestoneId`, `POST /:id/risks-issues`
- **Documents (`/api/documents`)**: `GET/POST /folders`, `GET/POST /`, `GET /:id`, `POST /:id/versions`, `GET /:id/download`, `PATCH /:id/status`, `POST /:id/grants`
- **Meetings (`/api/meetings`)**: `GET/POST /`, `GET/PATCH /:id`, `POST /:id/rsvp`, `POST /:id/attendance`, `POST /:id/action-items`
- **Approvals (`/api/approvals`)**: `GET/POST /routes`, `GET/POST /`, `POST /:id/act`
- **Reports (`/api/reports`)**: `GET /summary`, `GET /member-services`, `GET /export` (`.xlsx` / `.csv` including `reportType=member_services`)
- **Knowledge (`/api/knowledge`)**: `GET/POST /`, `PATCH /:id`
- **Collaboration (`/api/collab`)**: `GET/POST /channels`, `GET/POST /channels/:id/messages`, `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`
- **Member Inquiries (`/api/inquiries`)**: `GET/POST /`, `POST /import`, `GET/PATCH /:id`
- **Internal Member Communications & Portal Admin (`/api/internal`)**:
  - `GET /member-comms/inbox` (`view=all|unassigned|mine|department|unread|pending|waiting_member|waiting_department|resolved|closed`)
  - `GET /member-comms/conversations/:id`, `POST /member-comms/conversations/:id/reply` (`visibility=public|internal_note`), `POST /member-comms/conversations/:id/attachments`, `GET /member-comms/attachments/:attachmentId`
  - `POST /member-comms/conversations/:id/assign`, `POST /member-comms/conversations/:id/refer`, `POST /member-comms/conversations/:id/escalate`, `POST /member-comms/conversations/:id/status`
  - `GET /portal-admin/members`, `POST /portal-admin/members/:id/verify`, `POST /portal-admin/members/:id/status`
  - `GET/POST /portal-admin/categories`, `PATCH /portal-admin/categories/:id`
  - `GET/PUT /portal-admin/settings`, `GET /portal-admin/content`, `POST /portal-admin/help-articles`, `POST /portal-admin/announcements`
- **Administration (`/api/admin`)**: `GET/POST /users`, `PATCH /users/:id`, `POST /users/:id/reset-token`, `GET/POST /roles`, `PUT /roles/:id/permissions`, `GET /audit-logs`, `DELETE /sessions/:sessionId`, `GET/POST /backups`, `POST /backups/:id/verify-restore`, `GET/PATCH /integrations`, `POST /integrations/:id/test`, `GET /system-health`, `PUT /system-config`

## Member Portal Endpoints (`/api/portal`) & Real-Time WebSocket
- **Public Portal (`/api/portal/public`)**: `GET /overview`, `GET /categories`, `GET /help`, `GET /announcements`
- **Member Authentication (`/api/portal/auth`)**: `POST /register`, `POST /otp/send`, `POST /otp/verify`, `POST /login`, `POST /mfa/verify`, `POST /recovery/request`, `POST /recovery/reset`, `POST /logout`
- **Authenticated Member Workspace (`/api/portal/me`, requires Member Bearer Token)**:
  - `GET /dashboard`, `GET/PATCH /profile`, `POST /membership-verification`
  - `GET /security`, `DELETE /sessions/:sessionId`, `POST /change-password`, `POST /mfa/setup`, `POST /mfa/enable`, `POST /mfa/disable`
  - `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `PUT /notification-preferences`
  - `GET/POST /conversations`, `GET /conversations/:id`, `POST /conversations/:id/messages`, `POST /conversations/:id/attachments`, `GET /attachments/:attachmentId`, `POST /conversations/:id/resolve-request`, `POST /conversations/:id/reopen`
- **Real-Time WebSocket (`/ws/messaging?scope=member|staff&token=<bearer_token>`)**: Streams `conversation:created`, `message:created` (`public` only for member sockets), `attachment:uploaded`, and `conversation:updated` events.
