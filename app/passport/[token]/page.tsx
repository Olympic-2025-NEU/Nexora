// SPDX-License-Identifier: AGPL-3.0-only
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { CheckCircle2, CircleAlert, Clock3, MapPin, Package, ShieldCheck } from "lucide-react";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createQrService } from "@/contexts/traceability/application/qr-token";

export const instant = false;

const eventNames: Record<string, string> = {
  "trading.receipt.confirmed.v1": "Đã nhập kho",
  "trading.issue.confirmed.v1": "Đã xuất kho",
  "trading.transfer.confirmed.v1": "Đã chuyển đến đối tác",
  "trading.receiving.confirmed.v1": "Đối tác đã nhận hàng",
  "trading.stocktake.confirmed.v1": "Đã kiểm kê",
  "trading.sale.recorded.v1": "Đã bán",
  "transfer.announced.v1": "Thông báo chuyển hàng",
  "receipt.confirmed.v1": "Xác nhận nhận hàng",
  "downstream.impact.v1": "Thông tin từ bên nhận",
};
const gapNames: Record<string, string> = {
  no_confirmed_trace_events: "Chưa có bước truy xuất được công bố.",
  projection_pending: "Một số bước mới đang được cập nhật.",
  partner_source_unverified: "Có thông tin do đối tác cung cấp, chưa được xác minh như chứng từ tại đơn vị này.",
  source_investigation: "Một chứng từ nguồn cần được kiểm tra thêm.",
  remote_source_unavailable: "Chưa nhận được đầy đủ lịch sử từ đơn vị trước đó.",
  local_allocation_unknown: "Chưa xác định được phiếu nhập nguồn của một lần xuất.",
  receiving_discrepancy: "Số lượng gửi và thực nhận có chênh lệch.",
  evidence_investigation: "Một bằng chứng đang được kiểm tra.",
  evidence_truncated: "Chỉ một phần bằng chứng được hiển thị.",
  timeline_not_disclosed: "Chủ sở hữu chưa công bố lịch sử của lô.",
};

function dateText(value: string) {
  return new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function PassportPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const passport = await createQrService(getPrismaClient(), process.env.PUBLIC_BASE_URL)
    .publicPassport(token);
  if (!passport) notFound();
  const complete = passport.verificationState === "confirmed";
  return <main className="min-h-screen bg-slate-50 pb-12 text-slate-900">
    <div className="mx-auto max-w-3xl px-4 pt-5 sm:px-6">
      <header className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-6 text-white shadow-xl shadow-slate-900/10 sm:p-9">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-sky-200"><ShieldCheck className="h-4 w-4" /> Nexora · Hộ chiếu lô hàng</p>
        <h1 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl">{passport.productName}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-white/15 px-3 py-1.5">Lô {passport.publicLotCode}</span>
          <span className={`rounded-full px-3 py-1.5 ${complete ? "bg-emerald-400/20 text-emerald-100" : "bg-amber-300/20 text-amber-100"}`}>
            {complete ? "Lịch sử đã công bố" : "Lịch sử còn thiếu thông tin"}</span>
        </div>
        <p className="mt-5 max-w-xl text-sm leading-6 text-blue-100">Xem những bước đã được phép công bố của lô hàng này, từ nguồn sớm nhất đã biết đến các lần lưu chuyển sau đó.</p>
      </header>

      <section className="mt-5 grid gap-3 sm:grid-cols-2" aria-label="Thông tin lô hàng">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500"><MapPin className="h-4 w-4 text-blue-600" /> Đơn vị cung ứng trực tiếp</div>
          <p className="mt-2 text-lg font-semibold">{passport.originDisplayName ?? "Nguồn chưa được nêu tên"}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">Tên nguồn chỉ hiện khi nằm trong thông tin được phép công bố.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500"><Clock3 className="h-4 w-4 text-blue-600" /> Dữ liệu cập nhật</div>
          <p className="mt-2 text-lg font-semibold">{dateText(passport.asOf)}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">Các đơn vị trong chuỗi có thể bổ sung lịch sử sau thời điểm này.</p>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-label="Hành trình đã công bố">
        <div className="flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Package className="h-5 w-5" /></div>
          <div><h2 className="text-xl font-semibold">Hành trình lô hàng</h2>
            <p className="mt-1 text-sm text-slate-500">Các bước được xếp từ sớm đến muộn.</p></div></div>
        {passport.timeline.length ? <ol className="relative ml-3 mt-7 border-l-2 border-blue-100 pl-7">
          {passport.timeline.map((item, index) => <li key={`${item.type}-${item.occurredAt}-${index}`} className="relative pb-7 last:pb-0">
            <span className="absolute -left-[2.3rem] top-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-blue-200 bg-white text-[10px] font-semibold text-blue-700">{index + 1}</span>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{eventNames[item.type] ?? "Bước truy xuất"}</h3>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.verificationState === "confirmed"
                  ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                  {item.verificationState === "confirmed" ? "Có chứng từ xác nhận" :
                    item.verificationState === "partner_asserted" ? "Do đối tác cung cấp" : "Chưa đầy đủ"}</span></div>
              <p className="mt-2 text-sm text-slate-600">{dateText(item.occurredAt)}</p>
              {item.sentQuantity !== undefined && <p className="mt-2 text-sm text-slate-600">Số gửi: {item.sentQuantity} · Thực nhận: {item.actualQuantity ?? "chưa rõ"}</p>}
              {item.evidence.length > 0 && <div className="mt-3 border-t border-slate-200 pt-3">
                <p className="text-xs font-medium text-slate-600">Bằng chứng được công bố</p>
                {item.evidence.map((ref, evidenceIndex) => <p className="mt-1 text-xs" key={ref.id}>
                  {ref.url ? <a className="font-medium text-blue-700 underline" href={ref.url} rel="noreferrer">Xem tài liệu {evidenceIndex + 1}</a>
                    : <span>Đã ghi nhận tài liệu {evidenceIndex + 1}</span>}
                </p>)}
              </div>}
              <details className="mt-3 text-xs text-slate-500"><summary className="cursor-pointer">Thông tin kiểm tra kỹ thuật</summary>
                <p className="mt-1 break-all">Nguồn sự kiện: {item.sourceId}</p>
                <p className="break-all">Đơn vị phát hành: {item.issuer}</p>
                <p>Ghi nhận lúc {dateText(item.recordedAt)}</p></details>
            </div>
          </li>)}</ol> : <div className="mt-6 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">Chưa có bước nào được phép công bố. Vui lòng xem mục thông tin còn thiếu bên dưới.</div>}
      </section>

      <section className={`mt-5 rounded-2xl border p-5 sm:p-6 ${passport.gaps.length
        ? "border-amber-200 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-950"}`} aria-label="Mức độ đầy đủ của lịch sử">
        <h2 className="flex items-center gap-2 font-semibold">{passport.gaps.length ? <CircleAlert className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
          {passport.gaps.length ? "Thông tin còn thiếu hoặc cần kiểm tra" : "Không phát hiện khoảng thiếu trong dữ liệu hiện có"}</h2>
        {passport.gaps.length ? <ul className="mt-3 list-inside list-disc space-y-1 text-sm">{passport.gaps.map((gap) =>
          <li key={gap}>{gapNames[gap] ?? "Một phần lịch sử chưa được xác minh."}</li>)}</ul>
          : <p className="mt-2 text-sm">Trạng thái này chỉ nói về dữ liệu đã công bố tại thời điểm cập nhật.</p>}
      </section>
      <footer className="mt-7 px-2 text-center text-xs leading-5 text-slate-500">Hộ chiếu này chỉ hiển thị dữ liệu được cho phép công bố. Đây không phải chứng nhận chất lượng sản phẩm.</footer>
    </div>
  </main>;
}
