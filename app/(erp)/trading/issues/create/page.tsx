// SPDX-License-Identifier: AGPL-3.0-only
import { DocumentsClient } from "../../_components/documents-client";

export default function CreateIssuePage() {
  return <DocumentsClient kind="issues" creating />;
}
