// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { lotDashboardRoute } from "@/contexts/traceability/application/lot-dashboard-http";

export const GET = (request: NextRequest) => lotDashboardRoute(request);
