# SPDX-License-Identifier: AGPL-3.0-only
# Start Nexora for local development.
#
# Default (host Next): infra only, APISIX → host.docker.internal:3000
#   ./deploy/scripts/dev-up.ps1 --instance-a --project nexora
#
# Docker ERP (needed for a second enterprise alongside host-dev A):
#   ./deploy/scripts/dev-up.ps1 --instance-b --apps
#
# Dual-enterprise smoke (A host + B containers):
#   ./deploy/scripts/dev-up.ps1 --instance-a --project nexora
#   ./deploy/scripts/dev-up.ps1 --instance-b --apps
param(
  [Parameter(Position = 0)]
  [string]$Instance,
  [string]$Project,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$Rest = @(),
  [switch]$Help
)

$ErrorActionPreference = 'Stop'

function Show-Usage {
  Write-Output @"
Usage:
  ./deploy/scripts/dev-up.ps1 --instance-a|--instance-b|--instance-c [--apps] [--project NAME]
  ./deploy/scripts/dev-up.ps1 a [project]          # legacy

Modes:
  (default)  Infra + local-admin; ERP upstream = host.docker.internal:3000 (npm run dev)
  --apps     Also start --profile apps; ERP upstream = erp:3000 (in-compose Next)

Dual enterprise (A host + B Docker):
  ./deploy/scripts/dev-up.ps1 --instance-a --project nexora
  ./deploy/scripts/dev-up.ps1 --instance-b --apps
"@
}

if ($Help) { Show-Usage; exit 0 }

$allArgs = @()
if ($Instance) { $allArgs += $Instance }
if ($Project) { $allArgs += $Project }
if ($Rest) { $allArgs += $Rest }

$resolvedInstance = $null
$resolvedProject = $null
$appsMode = $false
$i = 0
while ($i -lt $allArgs.Count) {
  $arg = $allArgs[$i]
  if ($arg -eq '--help' -or $arg -eq '-h') { Show-Usage; exit 0 }
  if ($arg -eq '--apps') { $appsMode = $true; $i++; continue }
  if ($arg -match '^--instance-([abc])$') {
    $resolvedInstance = $Matches[1]
    $i++; continue
  }
  if ($arg -match '^--project=(.+)$') {
    $resolvedProject = $Matches[1]
    $i++; continue
  }
  if ($arg -eq '--project') {
    if ($i + 1 -ge $allArgs.Count) { Write-Error 'Missing value for --project'; exit 1 }
    $resolvedProject = $allArgs[$i + 1]
    $i += 2; continue
  }
  if ($arg -match '^[abc]$' -and -not $resolvedInstance) {
    $resolvedInstance = $arg
    $i++; continue
  }
  if ($arg -match '^nexora' -and -not $resolvedProject) {
    $resolvedProject = $arg
    $i++; continue
  }
  Write-Error "Unknown argument: $arg (use --instance-a|--instance-b|--instance-c [--apps])"
  exit 1
}

if (-not $resolvedInstance) { $resolvedInstance = 'a' }
if (-not $resolvedProject) { $resolvedProject = "nexora-$resolvedInstance" }

Set-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))
$env:DOCKER_BUILDKIT = '1'
$env:COMPOSE_DOCKER_CLI_BUILD = '1'

node deploy/scripts/prepare.mjs $resolvedInstance
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$envFile = "deploy/instances/$resolvedInstance.env"
if (-not (Test-Path $envFile)) {
  Write-Error "Missing $envFile — run bootstrap first or copy from .env.example"
  exit 1
}
node deploy/config.mjs --file $envFile
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$erpUpstream = if ($appsMode) { 'erp:3000' } else { 'host.docker.internal:3000' }
node deploy/scripts/render-apisix-routes.mjs $envFile --erp-upstream=$erpUpstream
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

New-Item -ItemType Directory -Force -Path deploy/certs | Out-Null
if (-not (Test-Path deploy/certs/.gitkeep)) { Set-Content -Path deploy/certs/.gitkeep -Value '' }

$composeArgs = @(
  'compose', '-f', 'deploy/compose.yml', '-f', 'deploy/compose.local-admin.yml',
  '--env-file', $envFile, '-p', $resolvedProject
)
if ($appsMode) { $composeArgs += @('--profile', 'apps', '--profile', 'core') }

# Compose interpolates ${VAR} from the process environment before --env-file.
# Clear host overrides so instance env values (e.g. OIDC_BASE_URL=http://keycloak-b:8080) win.
$composePolluters = @(
  'OIDC_BASE_URL', 'OIDC_ISSUER_URL', 'OIDC_JWKS_URL', 'OIDC_FRONTEND_URL', 'OIDC_AUDIENCE',
  'OIDC_CLIENT_ID_ERP', 'OIDC_CLIENT_ID_DXLAB', 'OIDC_REDIRECT_URI_ERP', 'OIDC_REDIRECT_URI_DXLAB',
  'OIDC_GATEWAY_CLIENT_ID', 'OIDC_GATEWAY_CLIENT_SECRET', 'OIDC_BACKCHANNEL_DYNAMIC',
  'DATABASE_URL', 'APP_DATABASE_URL', 'CORE_DATABASE_URL', 'MIGRATOR_DATABASE_URL',
  'PUBLIC_BASE_URL', 'GATEWAY_HTTP_PORT', 'GATEWAY_HTTPS_PORT', 'POSTGRES_HOST_PORT',
  'KEYCLOAK_HOST_PORT', 'FLOWABLE_HOST_PORT', 'INSTANCE_ID', 'ORG_CODE', 'NEXORA_IMAGE_TAG',
  'APISIX_RENDERED_PATH', 'ERP_UPSTREAM'
)
foreach ($name in $composePolluters) {
  Remove-Item "Env:$name" -ErrorAction SilentlyContinue
}

Write-Output "Starting (instance=$resolvedInstance, project=$resolvedProject, ERP_UPSTREAM=$erpUpstream, apps=$appsMode)..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
# Prefer existing local images; only pull base images that are missing.
& docker @composeArgs up -d --pull missing
$composeExit = $LASTEXITCODE
if ($composeExit -eq 0) {
  & docker @composeArgs up -d --force-recreate --no-deps gateway
  $composeExit = $LASTEXITCODE
}
$ErrorActionPreference = $prevEap
if ($composeExit -ne 0) { exit $composeExit }

$port = '15432'
$gwHttp = '19080'
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*POSTGRES_HOST_PORT\s*=\s*(.+)\s*$') {
    $port = $Matches[1].Trim().Trim('"').Trim("'")
  }
  if ($line -match '^\s*GATEWAY_HTTP_PORT\s*=\s*(.+)\s*$') {
    $gwHttp = $Matches[1].Trim().Trim('"').Trim("'")
  }
}

Write-Output ""
Write-Output "Up. Project prefix: $resolvedProject-  |  Gateway: http://127.0.0.1:$gwHttp"
Write-Output "ERP upstream → $erpUpstream"
if (-not $appsMode) {
  Write-Output "Host Next: DATABASE_URL → 127.0.0.1:$port then npm run db:migrate && npm run dev"
  Write-Output "Second enterprise needs its own ERP: ./deploy/scripts/dev-up.ps1 --instance-b --apps"
} else {
  Write-Output "Docker ERP/worker/core-data started (no host npm run dev required for this instance)."
  Write-Output "Login: KC_DEV_USERNAME / KC_DEV_USER_PASSWORD from $envFile"
  Write-Output "If MFA blocks login: `$env:DEMO_ONLY='true'; node deploy/scripts/fix-local-demo-users.mjs $envFile"
}
Write-Output "Legacy A project name: --project nexora"
