// SPDX-License-Identifier: AGPL-3.0-only
// Generated from contracts/openapi/nexora-v1.yaml by scripts/generate-dxlab-api-types.mjs.
export interface Me {
  userId: string;
  organizationId: string;
  roles: ("administrator" | "warehouse_staff" | "warehouse_manager" | "cashier" | "auditor")[];
  unitIds: (string)[];
  displayName: string;
}
export interface Organization {
  id: string;
  instanceId: string;
  code: string;
  name: string;
  timezone: string;
  status: string;
  version: number;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
}
export interface OrganizationPatch {
  name?: string;
  contactEmail?: (string) | null;
  contactPhone?: (string) | null;
  address?: (string) | null;
  timezone?: string;
  version?: number;
}
export interface Member {
  id: string;
  keycloakSub: string;
  displayName: string;
  email?: string;
  role: "administrator" | "warehouse_staff" | "warehouse_manager" | "cashier" | "auditor";
  roles: ("administrator" | "warehouse_staff" | "warehouse_manager" | "cashier" | "auditor")[];
  status: string;
  warehouseIds?: (string)[];
  version: number;
  provisionalPassword?: string;
  keycloakCreated?: boolean;
}
export interface MemberCreate {
  username: string;
  displayName: string;
  email?: string;
  roles: ("administrator" | "warehouse_staff" | "warehouse_manager" | "cashier" | "auditor")[];
  warehouseIds?: (string)[];
  temporaryPassword?: string;
}
export interface MemberPatch {
  roles?: ("administrator" | "warehouse_staff" | "warehouse_manager" | "cashier" | "auditor")[];
  status?: "active" | "disabled";
  displayName?: string;
  email?: (string) | null;
  warehouseIds?: (string)[];
  version?: number;
}
export interface Partner {
  id: string;
  issuerInstanceId: string;
  code: string;
  displayName: string;
  contactEmail?: string;
  status: string;
  connectionStatus?: string;
  version: number;
}
export interface PartnerCreate {
  issuerInstanceId: string;
  code: string;
  displayName: string;
  contactEmail?: string;
}
export interface PartnerPatch {
  displayName?: string;
  status?: "active" | "suspended";
  contactEmail?: (string) | null;
  version?: number;
}
export interface PartnerConnectionInput {
  endpointUrl: string;
  outboundTokenUrl: string;
  outboundClientId: string;
  outboundSecretRef: string;
  outboundAudience: string;
  inboundClientId: string;
  allowedInboundScope: string;
  status?: "active" | "rotating" | "disabled";
}
export interface PartnerConnectionView {
  partnerId: string;
  endpointHost: string;
  status: string;
  rotatedAt?: string;
}
export interface ApprovalTask {
  approvalRequestId: string;
  documentId: string;
  documentNumber: string;
  documentType: string;
  issuePurpose?: (string) | null;
  creatorSub: string;
  creatorDisplayName?: (string) | null;
  submittedAt: string;
  ageSeconds: number;
  warehouseIds: (string)[];
  lineHash: string;
  approvalState: string;
  processDefinitionVersion: number;
  approvalVersion: number;
  evidenceFileIds?: (string)[];
  linesSummary?: ({ lineNo: number; warehouseName: string; productName: (string) | null; variantSku: (string) | null; batchLocalCode: string; quantity: string; uomName: string })[];
}
export interface FileMetadata {
  id: string;
  mimeType: string;
  sizeBytes: number;
  scanState: "pending" | "clean" | "infected" | "error";
  visibility: string;
  checksum: string;
  scanAttempts?: number;
  scanErrorCode?: (string) | null;
  nextScanAt?: (string) | null;
  quarantinePurgedAt?: (string) | null;
}
export interface AiChatInput {
  question: string;
  batchId?: string;
  lotCode?: string;
  issuer?: string;
}
export interface AiChatResult {
  status: "answered" | "ambiguous" | "not_found" | "needs_input" | "help";
  requestId: string;
  answer?: string;
  sources?: (Record<string, unknown>)[];
  candidates?: (Record<string, unknown>)[];
  hint?: string;
  missing?: ("lotCode" | "issuer")[];
  prompt?: string;
  aiUnavailable?: boolean;
  riskAlerts?: (Record<string, unknown>)[];
}
export interface AiDraftProposeInput {
  request?: string;
  question?: string;
  batchId?: string;
  lotCode?: string;
  issuer?: string;
  fields?: Record<string, unknown>;
}
export interface AiDraftProposeResult {
  status: "proposed" | "ambiguous" | "incomplete" | "empty";
  requestId: string;
  proposalId?: (string) | null;
  fields?: Record<string, unknown>;
  sources?: (Record<string, unknown>)[];
  warnings?: (Record<string, unknown>)[];
  candidates?: (Record<string, unknown>)[];
  hint?: string;
}
export interface AiDraftCreateInput {
  proposalId: string;
  fields: { warehouseId: string; batchId: string; quantity: string; unit: string };
  note?: string;
}
export interface AiDraftCreateResult {
  status: "created";
  proposalId: string;
  draftDocumentId: string;
  fields: Record<string, unknown>;
  sourceIds: (string)[];
  requestId?: string;
}
