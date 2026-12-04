#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Start Nexora for local development.
#
# Default (host Next): infra only, APISIX → host.docker.internal:3000
# Docker ERP (second enterprise): --apps → ERP upstream erp:3000 + --profile apps
set -euo pipefail
cd "$(dirname "$0")/../.."

usage() {
  cat <<'EOF'
Usage:
  ./deploy/scripts/dev-up.sh --instance-a|--instance-b|--instance-c [--apps] [--project NAME]
  ./deploy/scripts/dev-up.sh a [project]          # legacy

Modes:
  (default)  Infra + local-admin; ERP upstream = host.docker.internal:3000 (npm run dev)
  --apps     Also start --profile apps; ERP upstream = erp:3000 (in-compose Next)

Dual enterprise (A host + B Docker):
  ./deploy/scripts/dev-up.sh --instance-a --project nexora
  ./deploy/scripts/dev-up.sh --instance-b --apps
EOF
}

instance=""
project=""
apps_mode=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --apps) apps_mode=1; shift ;;
    --instance-a|--instance-b|--instance-c)
      instance="${1#--instance-}"
      shift
      ;;
    --project=*)
      project="${1#--project=}"
      shift
      ;;
    --project)
      [[ $# -ge 2 ]] || { >&2 printf '%s\n' 'Missing value for --project'; exit 1; }
      project="$2"
      shift 2
      ;;
    a|b|c)
      [[ -z "$instance" ]] || { >&2 printf '%s\n' 'Instance already set'; exit 1; }
      instance="$1"
      shift
      ;;
    nexora*)
      [[ -z "$project" ]] || { >&2 printf '%s\n' 'Project already set'; exit 1; }
      project="$1"
      shift
      ;;
    *)
      >&2 printf '%s\n' "Unknown argument: $1 (use --instance-a|--instance-b|--instance-c [--apps])"
      exit 1
      ;;
  esac
done

instance="${instance:-a}"
project="${project:-nexora-$instance}"
case "$instance" in a|b|c) ;; *) >&2 printf '%s\n' 'Choose instance a, b, or c'; exit 1;; esac

export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1

node deploy/scripts/prepare.mjs "$instance"
env_file="deploy/instances/$instance.env"
[[ -f "$env_file" ]] || { >&2 printf '%s\n' "Missing $env_file — run bootstrap or copy from .env.example"; exit 1; }
node deploy/config.mjs --file "$env_file"

if [[ "$apps_mode" -eq 1 ]]; then
  erp_upstream="erp:3000"
else
  erp_upstream="host.docker.internal:3000"
fi
node deploy/scripts/render-apisix-routes.mjs "$env_file" --erp-upstream="$erp_upstream"
mkdir -p deploy/certs
touch deploy/certs/.gitkeep

compose=(docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml --env-file "$env_file" -p "$project")
if [[ "$apps_mode" -eq 1 ]]; then
  compose+=(--profile apps --profile core)
fi

# Compose interpolates ${VAR} from the process environment before --env-file.
# Clear host overrides so instance env values (e.g. OIDC_BASE_URL=http://keycloak-b:8080) win.
for name in \
  OIDC_BASE_URL OIDC_ISSUER_URL OIDC_JWKS_URL OIDC_FRONTEND_URL OIDC_AUDIENCE \
  OIDC_CLIENT_ID_ERP OIDC_CLIENT_ID_DXLAB OIDC_REDIRECT_URI_ERP OIDC_REDIRECT_URI_DXLAB \
  OIDC_GATEWAY_CLIENT_ID OIDC_GATEWAY_CLIENT_SECRET OIDC_BACKCHANNEL_DYNAMIC \
  DATABASE_URL APP_DATABASE_URL CORE_DATABASE_URL MIGRATOR_DATABASE_URL \
  PUBLIC_BASE_URL GATEWAY_HTTP_PORT GATEWAY_HTTPS_PORT POSTGRES_HOST_PORT \
  KEYCLOAK_HOST_PORT FLOWABLE_HOST_PORT INSTANCE_ID ORG_CODE NEXORA_IMAGE_TAG \
  APISIX_RENDERED_PATH ERP_UPSTREAM
do
  unset "$name" || true
done

printf '%s\n' "Starting (instance=$instance, project=$project, ERP_UPSTREAM=$erp_upstream, apps=$apps_mode)..."
"${compose[@]}" up -d --pull missing
"${compose[@]}" up -d --force-recreate --no-deps gateway

port="$(awk -F= '/^POSTGRES_HOST_PORT=/{gsub(/\r/,""); print $2; exit}' "$env_file")"
port="${port:-15432}"
gw_http="$(awk -F= '/^GATEWAY_HTTP_PORT=/{gsub(/\r/,""); print $2; exit}' "$env_file")"
gw_http="${gw_http:-19080}"

printf '\n%s\n' "Up. Project prefix: ${project}-  |  Gateway: http://127.0.0.1:${gw_http}"
printf '%s\n' "ERP upstream → ${erp_upstream}"
if [[ "$apps_mode" -eq 0 ]]; then
  printf '%s\n' "Host Next: DATABASE_URL → 127.0.0.1:${port} then npm run db:migrate && npm run dev"
  printf '%s\n' "Second enterprise needs its own ERP: ./deploy/scripts/dev-up.sh --instance-b --apps"
else
  printf '%s\n' "Docker ERP/worker/core-data started (no host npm run dev required for this instance)."
  printf '%s\n' "Login: KC_DEV_USERNAME / KC_DEV_USER_PASSWORD from ${env_file}"
  printf '%s\n' "If MFA blocks login: DEMO_ONLY=true node deploy/scripts/fix-local-demo-users.mjs ${env_file}"
fi
printf '%s\n' "Legacy A project name: --project nexora"
