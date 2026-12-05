// SPDX-License-Identifier: AGPL-3.0-only
import { toast } from "sonner";

export function toastSuccess(message: string) {
  toast.success(message, { position: "top-right", duration: 4000 });
}

export function toastError(message: string) {
  toast.error(message, { position: "top-right", duration: 5000 });
}
