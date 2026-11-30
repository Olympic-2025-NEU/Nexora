# D21 — Partner link over public URL + UUID trust id

- **Status:** Accepted
- **Related:** [0005-federation-trust-m2m.md](./0005-federation-trust-m2m.md), [BRD-partner-link.md](../requirements/BRD-partner-link.md), [federation-outbound.md](../../deploy/federation-outbound.md)
- **Date:** 2026-11-30

## Context

Local A↔B demos used a shared Docker network (`nexora-federation`) and short trust ids (`nexora-a` / `nexora-b` from compose `INSTANCE_ID`). That path does not match production, where two self-hosted enterprises connect over the public internet using each other's gateway URL. Short human-picked ids also collide when two independent installs choose the same compose slot or org nickname.

## Decision

1. **One product path** for local and prod: store and call `PartnerConnection.endpointUrl` (and token URL) as the partner's **public base / gateway URL**. Worker outbound never depends on Docker DNS aliases (e.g. `gateway-*.nexora.test`).
2. **Trust id** = `organization.instanceId`, a **UUID** provisioned at org create and used as federation `issuerInstanceId`. Display `organization.code` (e.g. `ORG-A`) is not the trust key. Compose `INSTANCE_ID` remains a local project/port label only.
3. **Connection card** exchanged out-of-band: `publicBaseUrl` + `instanceId` (UUID) + M2M materials (unchanged).
4. **Handshake** must call the partner connectivity probe and require the remote-asserted `instanceId` to match the stored `Partner.issuerInstanceId` before treating the link as verified (`LINK_IDENTITY_MISMATCH` otherwise).
5. **Mutual confirmation:** saving a link starts as `pending` after a public `GET /api/v1/federation/hello` health-check and `POST /api/v1/federation/link-requests`. The remote admin **accepts** before both sides become `active`. Outbound notices and transfer confirm require `PartnerConnection.status = active`.
6. **Local same-machine test** uses host-published URLs (`http://127.0.0.1:19081`, etc.) as a stand-in address only. Prod swaps in real HTTPS domains. Optional env `ALLOW_LOCAL_FEDERATION_URLS=true` relaxes SSRF to permit loopback/private/HTTP for demo; production keeps HTTPS + public host rules.
7. Shared Docker federation network is **optional convenience**, not required for correctness.

## Consequences

- Seeds/scripts must stop assuming `nexora-${INSTANCE_ID}` as the trust id; partners reference each other's org UUID (from DB or fixture manifest).
- OpenAPI/UI copy: “mã định danh hệ thống” = UUID; operators paste the partner's UUID, not `nexora-b`.
- Collision of display codes or compose slots does not break federation; duplicate UUID on one local partner table still fails `UNIQUE(issuer_instance_id)`.
