## Installation

### Manual Installation

> **Node.js 24.22.1 is required** It is pinned identically in `.nvmrc`,
> in `package.json` (`engines.node`), in CI and in `docker/staging/Dockerfile`, so local
> development, continuous integration and production all run the same runtime. With
> [nvm](https://github.com/nvm-sh/nvm), run `nvm use` in the project root to select it
> (`nvm install` first, if you don't have it).

1. Clone the repository
2. Install the dependencies with `npm install`. To include dev dependencies, use `npm install --dev`.<br />
   If you encounter issues while installing dependencies, It could be due to mismatched versions or compatibility
   problems between React, React DOM, and Material UI, You can use the command `npm install --legacy-peer-deps` to
   resolve the problem temporary. You can find below two links that describe the problem:<br>
   [mui/material-ui#44203](https://github.com/mui/material-ui/issues/44203)<br>
   [mui/material-ui#42428](https://github.com/mui/material-ui/pull/42428)

3. Install Postgresql and create a database.
   Prisma initial migration requires the CREATE DATABASE privilege.

```sql
CREATE USER sovisuplus WITH PASSWORD '**************';
ALTER USER sovisuplus CREATEDB;
[DROP DATABASE sovisuplus;]
CREATE DATABASE sovisuplus;
GRANT ALL PRIVILEGES ON DATABASE sovisuplus to sovisuplus;
```

In case you are using PostgreSQL v15 the `CREATE` privilege do not grant to everyone on the public schema by default. To
resolve this problem you need to change the database owner using the following command

```sql
ALTER DATABASE sovisuplus OWNER TO sovisuplus ;
```

Fuzzy search requires the database to be created with a **UTF-8 locale, not `C`**. The
documents typo-variant lookup splits candidate strings with the POSIX class
`[^[:alnum:]]+`, which is locale-dependent: under `LC_CTYPE=C`, `[:alnum:]` collapses to
ASCII and the lookup silently stops producing variants for non-Latin scripts. Nothing
errors, results just get worse. Check with `SHOW lc_ctype;` (or
`SELECT datcollate, datctype FROM pg_database WHERE datname = current_database();` on
newer servers) and expect something like `fr_FR.UTF-8` or `en_US.utf8`.

Fuzzy search relies on the `pg_trgm` extension (shipped with PostgreSQL contrib packages and the official `postgres`
Docker image). Migrations create it with `CREATE EXTENSION IF NOT EXISTS pg_trgm`. Since PostgreSQL 13 `pg_trgm` is a
trusted extension, so the database owner (see above) can create it. If the application role is neither owner nor
allowed to `CREATE` on the database (e.g. a managed PostgreSQL service), ask your DBA to run once:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

4. Run Keycloak with Docker

```bash
docker run -e KEYCLOAK_ADMIN=admin -e KEYCLOAK_ADMIN_PASSWORD=admin -p 8080:8080 quay.io/keycloak/keycloak:22.0.0 start-dev
```

Or with the provided docker-compose file.

```bash
cd keycloak
cp .env.sample .env
# Edit the .env file with your own configuration
docker-compose up -d
```

The first method will force you to do the configuration manually for each launch, while the second method will
preserve your configuration.

Access Keycloak at `http://localhost:8080` and create :

- a realm named from the organisation using SoVisu+ (e.g. `myuniversity`)
- a sovisuplus client of type `openid-connect` with the following settings:
  - Client ID: `sovisuplus`
  - Valid Redirect URIs: `http://localhost:3000/*`
  - Valid post logout redirect URIs: `http://localhost:3000/api/auth/signout`
  - Web Origins: `http://localhost:3000`
  - Client authentication: `On`
- Add a credential to the client with the following settings:
  - Client Authenticator : `Client Id and Secret`
  - Client Secret: `credential_generated_by_keycloak_here`

5. Create a `.env` file in the root directory of the project and fill it with the same content as the `.env.sample`
   file.
   Adapt the values to your local configuration needs.

Following table gives detailed information on each environment variable:

| Name                                      | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Secret? | Server / Client | Instance dependant | Dev / Prod                             | Transpilation time |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------- | ------------------ | -------------------------------------- | ------------------ |
| NEXT_PUBLIC_SUPPORTED_LOCALES             | Application available languages                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | n       | server & client | n                  | prod                                   | y                  |
| NEXT_PUBLIC_BASE_URL                      | Base URL for the application (e.g. http://localhost:3000)                                                                                                                                                                                                                                                                                                                                                                                                                                                | n       | client          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_WS_SCHEME                     | Web socket scheme for message listener                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | n       | client          | y (ws or wss)      | prod                                   | n                  |
| NEXT_PUBLIC_WS_HOST                       | Web socket host for message listener                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | n       | client          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_WS_PORT                       | Web socket port for message listener (client side listening)                                                                                                                                                                                                                                                                                                                                                                                                                                             | n       | client          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_WS_PATH                       | Web socket path for message listener                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | n       | client          | y                  | prod                                   | n                  |
| DATABASE_URL                              | Sovisuplus database url                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | y       | server          | y                  | prod                                   | n                  |
| DATABASE_URL_TEST                         | Sovisuplus test database url                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | n       | server          | y                  | dev                                    | n                  |
| NEXT_PUBLIC_ORCID_URL                     | Orcid connexion url                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | n       | server & client | y                  | prod (orcid.org) / dev (sandbox.orcid) | n                  |
| NEXT_PUBLIC_ORCID_SCOPES                  | Orcid scopes authorizations                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | n       | server & client | y                  | prod                                   | n                  |
| NEXT_PUBLIC_ORCID_CLIENT_ID               | Orcid client institution id                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | n       | server & client | y                  | prod                                   | n                  |
| ORCID_CLIENT_SECRET                       | Orcid institution client secret pwd                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | y       | server          | y                  | prod                                   | n                  |
| ORCID_PUBLIC_API_URL                      | ORCID public data API base for the manual-add preview. Defaults to `https://pub.orcid.org`; independent of the OAuth host so real ORCIDs resolve even when OAuth uses the sandbox.                                                                                                                                                                                                                                                                                                                       | n       | server          | n                  | prod (pub.orcid.org)                   | n                  |
| KEYCLOAK_CLIENT_ID                        | Keycloak client institution identifier                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | n       | server          | y                  | prod                                   | n                  |
| KEYCLOAK_CLIENT_SECRET                    | Keycloak institution client secret pwd                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | y       | server          | y                  | prod                                   | n                  |
| KEYCLOAK_ISSUER                           | Keycloak institution issuer url                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | y       | server          | y                  | prod                                   | n                  |
| KEYCLOAK_PUBLIC_URL                       | Keycloak institution base url                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | n       | server          | y                  | prod                                   | n                  |
| KEYCLOAK_IDP_HINT                         | Alias of the Keycloak identity provider targeted by the `/transient-sso` route (direct sign-in without the splash screen, through `kc_idp_hint`). When empty, the route answers 403.                                                                                                                                                                                                                                                                                                                     | n       | server          | y                  | prod                                   | n                  |
| NEXTAUTH_SECRET                           | Sovisuplus secret for authentication                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | y       | server          | y                  | prod                                   | n                  |
| JWT_TOKEN_EXPIRATION_HOURS                | Expiration time for JWT tokens (in hours)                                                                                                                                                                                                                                                                                                                                                                                                                                                                | n       | server          | y                  | prod                                   | n                  |
| AMQP_USER                                 | App user name for connecting to AMQP                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | y       | server          | y                  | prod                                   | n                  |
| AMQP_PASSWORD                             | App password for connecting to AMQP bus                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | y       | server          | y                  | prod                                   | n                  |
| AMQP_HOST                                 | AMQP bus host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | y       | server          | y                  | prod                                   | n                  |
| AMQP_PORT                                 | AMQP bus port                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | y       | server          | y                  | prod                                   | n                  |
| AMQP_QUEUE_NAME                           | AMQP bus queue name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | n       | server          | y                  | prod                                   | n                  |
| AMQP_EXCHANGE_NAME                        | AMQP bus exchange name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | n       | server          | y                  | prod                                   | n                  |
| GRAPHQL_ENDPOINT_ENABLED                  | Enable/disable GraphQL queries                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | n       | server          | y                  | prod                                   | n                  |
| GRAPHQL_ENDPOINT_URL                      | GraphQL API url                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | y       | server          | y                  | prod                                   | n                  |
| GRAPHQL_API_KEY_ENABLED                   | Enable/disable key for GraphQL API authentication                                                                                                                                                                                                                                                                                                                                                                                                                                                        | y       | server          | y                  | prod                                   | n                  |
| GRAPHQL_API_KEY                           | GraphQL API key                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | y       | server          | y                  | prod                                   | n                  |
| PERSPECTIVE_ROLES_FILTER                  | JSON array of contribution roles (LOC relator terms) linking a publication to the selected perspective: a document is listed (and counted in the dashboard) for a person (or a structure's members) only if they contributed with at least one of these roles. Empty/unset/invalid disables the filter.                                                                                                                                                                                                  | n       | server          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER | JSON array of contribution roles (LOC relator terms) allowed to appear in the contributors column of the publication list: documents having at least one contributor with none of these roles are excluded from the list, so contributors holding only roles outside this list are never displayed. Empty/unset/invalid disables the filter. Not sensitive: also read client-side (HAL deposit "on behalf of" contributors). The deployment maps it from the unprefixed `PUBLICATION_LIST_ROLES_FILTER`. | n       | server & client | y                  | prod                                   | n                  |
| VOCABS_URL                                | API URL for concept keyword                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | y       | server          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_AVAILABLE_VOCABS              | Available concept vocabularies                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | n       | server & client | y                  | prod                                   | n                  |
| DEFAULT_SELF_SCOPED_ROLES                 | Default roles for people on their own data                                                                                                                                                                                                                                                                                                                                                                                                                                                               | n       | server          | y                  | prod                                   | n                  |
| NODE_TLS_REJECT_UNAUTHORIZED              | For dev with self-signed SSL                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | n       | —               | y                  | dev                                    | n                  |
| NEXT_PUBLIC_CAS_URL                       | CAS institution URL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | n       | server & client | n                  | prod                                   | y                  |
| NEXT_PUBLIC_INSTITUTION_NAME              | University name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | n       | server & client | y                  | prod                                   | n                  |
| FIELD_ENC_PRIMARY_KID                     | Orcid token encryption key ID                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | n       | server          | y                  | prod                                   | n                  |
| FIELD_ENC_KEYS_JSON                       | Orcid token encryption keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | y       | server          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_WARN_MISSING_IDENTIFIER_TYPES | Comma-separated list of PersonIdentifierType values (e.g. `idhals,orcid`) for which a warning is shown on the documents page when the logged-in user has not filled in the identifier. Leave empty to disable all warnings.                                                                                                                                                                                                                                                                              | n       | server & client | n                  | prod                                   | n                  |
| NEXT_PUBLIC_SUPPORT_SERVICE_EMAIL_ADDR    | Support service email address, shown on the 404 page and used by the sidebar help button when `NEXT_PUBLIC_HELP_LINK_TYPE=mail`                                                                                                                                                                                                                                                                                                                                                                          | n       | client          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_HELP_URL                      | Help page URL used by the sidebar help button when `NEXT_PUBLIC_HELP_LINK_TYPE=url` (opened in a new tab)                                                                                                                                                                                                                                                                                                                                                                                                | n       | client          | y                  | prod                                   | n                  |
| NEXT_PUBLIC_HELP_LINK_TYPE                | Sidebar help button target: `url` (uses `NEXT_PUBLIC_HELP_URL`) or `mail` (uses `NEXT_PUBLIC_SUPPORT_SERVICE_EMAIL_ADDR`). If the selected target is unset, the other one is used. The button is hidden when this variable is unset or invalid, or when neither target is set.                                                                                                                                                                                                                           | n       | client          | y                  | prod                                   | n                  |
| HAL_ENDPOINT                              | Base HAL API URL (defaults to `https://api-preprod.archives-ouvertes.fr`); the SWORD client appends `/sword/hal/`, the reference-data scripts append `/ref/...`                                                                                                                                                                                                                                                                                                                                          | n       | server          | y                  | prod                                   | n                  |
| HAL_SERVICE_ACCOUNT_LOGIN                 | HAL application service-account login used for SWORD basic auth                                                                                                                                                                                                                                                                                                                                                                                                                                          | y       | server          | n                  | prod                                   | n                  |
| HAL_SERVICE_ACCOUNT_PASSWORD              | HAL application service-account password used for SWORD basic auth                                                                                                                                                                                                                                                                                                                                                                                                                                       | y       | server          | n                  | prod                                   | n                  |
| HAL_UPLOADS_ROOT                          | Root directory for HAL deposit files (`hal-files` uploads + generated `hal-tei`); mounted as a volume in Docker                                                                                                                                                                                                                                                                                                                                                                                          | n       | server          | y                  | prod                                   | n                  |
| CHAT_ENABLED                              | Kill switch for the AI chat assistant. The chat is enabled unless this is exactly `false` (case-insensitive, surrounding spaces ignored). When disabled, the chat widget is not rendered and `POST /api/chat` returns 404. The other chat conditions (`CRISALID_AGENTS_API_URL`, resolved chat config) still apply; see [AI chat configuration](#ai-chat-configuration).                                                                                                                                 | n       | server          | n                  | prod                                   | n                  |
| CRISALID_AGENTS_API_URL                   | Base URL of the Crisalid Agents API backing the AI chat assistant (e.g. `http://crisalid-agents-chat-api:9100`); the server-side `/api/chat` proxy appends the `/agents/{name}/chat` endpoint path. Used only on the server (never exposed to the browser); the chat widget is displayed only when this variable is set and non-empty (and `CHAT_ENABLED` is not `false`).                                                                                                                               | n       | server          | y                  | prod                                   | n                  |
| CRISALID_AGENTS_AGENT                     | Name of the agent served by the Crisalid Agents API that the chat assistant talks to (`POST /agents/{name}/chat`). Optional: defaults to `generic_agent`.                                                                                                                                                                                                                                                                                                                                                | n       | server          | n                  | prod                                   | n                  |

6. Run the Prisma migration with `npx prisma migrate dev --name init`.
   On an existing database, fill the fuzzy-search columns of previously imported data with
   `npm run backfill:search-columns` (idempotent; the Docker image runs it at startup).
   Once, after deploying the person identifier `validated` column, align it with the graph with
   `npm run sync:identifiers-validation` (`sync:identifiers-validation:js` in the Docker image;
   idempotent, queries Apollo for every internal person, so it is not run at startup).
7. Run the development server with `npm run dev`.

To enable the AMQP listener, start a RabbitMQ instance on your local machine, fill in the `.env` file with the RabbitMQ parameters (`AMQP_USER`, `AMQP_PASSWORD`, `AMQP_HOST`, `AMQP_PORT`, `AMQP_EXCHANGE_NAME`, `AMQP_INTERACTIVE_QUEUE_NAME`, `AMQP_BATCH_QUEUE_NAME`) and run the listener: `npm run dev:listener`

The listener creates two queues (`sovisuplus-interactive` and `sovisuplus-batch` by default) and their dead-letter queues automatically at startup. It reconnects automatically if RabbitMQ is temporarily unavailable.

### AI chat configuration

The AI chat assistant is configured from a JSON file called `chat.json`. A sample, `chat.sample.json`,
is located at the repository root - it is also used as a fallback if chat.json is missing.
The chat widget is displayed only when `CHAT_ENABLED` is not `false` **and** `CRISALID_AGENTS_API_URL` is set **and** a config file resolves. Set `CHAT_ENABLED=false` to turn the chat off explicitly. When any of these conditions is not met, the widget is hidden, `POST /api/chat` returns 404, and the server logs the reason once (`[ChatConfigService] AI chat is disabled: …` — `CHAT_ENABLED` set to false, `CRISALID_AGENTS_API_URL` not set, or no usable chat config file found, with the paths tried).

Locally, `cp chat.sample.json chat.json` and edit it (the sample alone already works as a fallback).

The `/api/chat` proxy authenticates to the Crisalid Agents API with the signed-in user's Keycloak
access token (`Authorization: Bearer`). The access and refresh tokens are kept in the
`KeycloakSession` table, encrypted with the field-encryption keyring (`FIELD_ENC_*`) and keyed on
the Keycloak session id that the NextAuth JWT carries; the access token is refreshed before it
expires, the row is deleted at sign-out. The Keycloak client `sovisuplus` must carry the
`crisalid-agents-audience` default client scope (configured in crisalid-deployment) so that its
access tokens are accepted by the agents API. When the Keycloak session has ended and the token can
no longer be refreshed, the proxy answers `401 {"error": "reauthentication_required"}` and the
widget invites the user to sign in again; the rest of the application is unaffected.

The file holds:

- `systemPrompt` — sent to the agent (as a `role:"system"` message) to shape its behaviour, e.g.
  "answer concisely, no jokes". **Server-only** — injected by the `/api/chat` proxy and never sent
  to the browser. May contain `{{variable}}` placeholders (see below). Leaving it empty relies on the agent's own prompt which has no specific instruction (not recommended).
- `variables` — optional map of custom `{{key}}` values, so a deploying admin can parametrise the
  prompt by editing only this file. Merged over (and able to override) the app-provided defaults.
- `locales.<lang>.welcome` — the seeded welcome thread (`title` + `message`) shown when the widget
  opens.
- `locales.<lang>.suggestions` — the default prompt suggestions chips (`label` + `value`).

**Prompt variables.** `{{key}}` placeholders in `systemPrompt` are substituted server-side:

- `{{institutionName}}` — an app-provided default sourced from `NEXT_PUBLIC_INSTITUTION_NAME` (which
  the deployment maps from the unprefixed `INSTITUTION_NAME`), so it need not be re-typed.
- any key declared in the file's `variables` map — for values the app does not provide.
- an unknown placeholder resolves to an empty string.

Unknown locales fall back to `en`.

```jsonc
{
  "systemPrompt": "You are the research assistant for {{institutionName}}. Contact {{supportEmail}}.",
  "variables": { "supportEmail": "svp-support@example.edu" },
  "locales": {
    "en": {
      "welcome": {
        "title": "Welcome",
        "message": "Hi! I'm your SoVisu+ assistant…",
      },
      "suggestions": [
        {
          "label": "My publications",
          "value": "Show me my most recent publications.",
        },
      ],
    },
    "fr": {
      "welcome": { "title": "Bienvenue", "message": "Bonjour !…" },
      "suggestions": [],
    },
  },
}
```

### RBAC setup (required)

SoVisu+ uses a role-based access control (RBAC) file to seed roles & permissions into the database.

1. **Create your roles file**

   Copy the sample and edit it to match your needs:

   ```bash
   cp rbac.roles.sample.yaml rbac.roles.yaml
   # edit rbac.roles.yaml
   ```

2. **Run migrations (if not already done)**

   ```bash
   npx prisma migrate dev --name init
   ```

3. **Seed roles/permissions into the DB**

   ```bash
   # default looks for ./rbac.roles.yaml
   npm run init_roles

   # or pass an explicit file path
   npm run init_roles -- --file ./rbac.roles.yaml

   # or with compiled version
   npm run build:listener
   npm run init_roles:js ./rbac.roles.yaml
   ```

   This command is **idempotent**: run it any time you change the YAML file.

4. **Create your first admin (recommended)**
   - Sign in to the app once via Keycloak so your user is created in SoVisu+.
   - Then grant yourself a global admin role (replace `local-yourusername` with your local person UID):

   ```bash
   npm run assign_role -- \
     --role admin \
     --person-uid local-yourusername

   # or with compiled version

   npm run build:listener
   node dist-listener/src/scripts/assign_role.js --role admin --person-uid local-yourusername
   ```

See [Authorization with CASL](./authorization.md) for more details on role and permission management.
