import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { MobileShell } from "@/components/mobile-shell";
import { ClipboardList } from "lucide-react";

export const Route = createFileRoute("/history")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "سجل الطلبات | ممنون" },
      { name: "description", content: "تابع طلبات النقل والخدمات السابقة والنشطة في ممنون." },
      { property: "og:title", content: "سجل الطلبات | ممنون" },
      {
        property: "og:description",
        content: "تابع طلبات النقل والخدمات السابقة والنشطة في ممنون.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoryPage,
});

function HistoryPage() {
  const { session, loading } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [tab, setTab] = useState<"all" | "active" | "done">("all");
  const [showAllRequests, setShowAllRequests] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [nextOffset, setNextOffset] = useState(0);
  const loadSequenceRef = useRef(0);

  const loadHistory = useCallback(async (offset = 0, append = false) => {
    if (!session) return;
    const loadId = ++loadSequenceRef.current;
    if (append) setLoadingMore(true);
    else if (offset === 0) setInitialLoading(true);
    try {
      const { data: baseRows, error } = await (supabase as any).rpc("get_my_request_history", {
        p_limit: 20,
        p_offset: offset,
      });
      if (error) throw error;
      if (loadId !== loadSequenceRef.current) return;
      const historyRows = (baseRows ?? []) as any[];
      setHasMore(historyRows.length === 20);
      setNextOffset(offset + 20);

      const otherIds = [...new Set<string>(historyRows.map((row: any) =>
        String(row.customer_id === session.user.id ? row.provider_id : row.customer_id || ""),
      ).filter(Boolean))];
      const { data: profiles } = otherIds.length
        ? await supabase.from("profiles").select("id,avatar_url").in("id", otherIds)
        : { data: [] };
      const avatarById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile.avatar_url]));
      const attachmentPaths = [...new Set<string>(historyRows.map((row: any) => row.attachment_path).filter(Boolean))];
      const { data: signedAttachments } = attachmentPaths.length
        ? await supabase.storage.from("request-attachments").createSignedUrls(attachmentPaths, 1800)
        : { data: [] };
      const attachmentUrlByPath = new Map((signedAttachments ?? []).map((item: any) => [item.path, item.signedUrl]));
      const rows = historyRows.map((row: any) => {
        const otherId = row.customer_id === session.user.id ? row.provider_id : row.customer_id;
        return {
          ...row,
          workPhotoUrl: row.attachment_path ? attachmentUrlByPath.get(row.attachment_path) ?? null : null,
          personAvatarUrl: otherId ? avatarById.get(otherId) ?? null : null,
        };
      });
      if (loadId !== loadSequenceRef.current) return;
      setItems(current => {
        if (!append) return rows;
        const merged = new Map(current.map(row => [row.id, row]));
        rows.forEach(row => merged.set(row.id, row));
        return [...merged.values()].sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
      });
      setInitialLoading(false);
      setLoadingMore(false);
    } catch (loadError) {
      console.warn("[history] Request history unavailable:", loadError);
      if (loadId === loadSequenceRef.current) {
        if (!append) setItems([]);
        setHasMore(false);
        setInitialLoading(false);
        setLoadingMore(false);
      }
    }
  }, [session]);

  useEffect(() => {
    void loadHistory(0, false);
    return () => { loadSequenceRef.current += 1; };
  }, [loadHistory]);

  const loadMore = () => {
    if (hasMore && !loadingMore) void loadHistory(nextOffset, true);
  };

  if (loading) return null;
  if (!session) return <Navigate to="/auth" />;

  const lastHour = Date.now() - 60 * 60 * 1000;
  const filtered = items.filter((r) => {
    const matchesTime = showAllRequests || new Date(r.created_at).getTime() >= lastHour;
    const matchesTab = tab === "all"
      ? true
      : tab === "active"
        ? ["pending", "searching", "accepted", "in_progress"].includes(r.status)
        : ["completed", "cancelled"].includes(r.status);
    return matchesTime && matchesTab;
  });

  return (
    <MobileShell>
      <div className="px-5 pt-10">
        <h1 className="text-3xl font-black mb-4">سجل الطلبات</h1>

        <div className="flex gap-2 mb-3">
          <button type="button" onClick={() => setShowAllRequests(false)} className={"px-4 py-2 rounded-xl text-xs font-bold btn-press " + (!showAllRequests ? "bg-primary text-primary-foreground" : "glass")}>آخر ساعة</button>
          <button type="button" onClick={() => setShowAllRequests(true)} className={"px-4 py-2 rounded-xl text-xs font-bold btn-press " + (showAllRequests ? "bg-primary text-primary-foreground" : "glass")}>كل الطلبات</button>
        </div>
        <div className="flex gap-2 mb-4">
          {(["all", "active", "done"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-xl text-xs font-bold btn-press ${tab === t ? "bg-primary text-primary-foreground" : "glass"}`}
            >
              {t === "all" ? "الكل" : t === "active" ? "نشطة" : "منجزة"}
            </button>
          ))}
        </div>

        {initialLoading && filtered.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2].map((item) => <div key={item} className="glass rounded-2xl p-4 flex items-center gap-3 animate-pulse"><div className="h-12 w-14 rounded-xl bg-muted" /><div className="flex-1 space-y-2"><div className="h-3 w-2/3 rounded bg-muted" /><div className="h-2.5 w-full rounded bg-muted" /><div className="h-2.5 w-1/3 rounded bg-muted" /></div></div>)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass rounded-2xl p-8 text-center text-sm text-muted-foreground">
            <ClipboardList className="h-10 w-10 mx-auto mb-3 opacity-50" />
            لا توجد طلبات بعد
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((r) => (
              <Link
                key={r.id}
                to="/request/$id"
                params={{ id: r.id }}
                className="glass rounded-2xl p-4 flex items-center gap-3 btn-press"
              >
                <div className="flex w-14 shrink-0 flex-col items-center gap-1">
                  {r.personAvatarUrl ? <img src={r.personAvatarUrl} alt="صورة الشخص" loading="lazy" decoding="async" className="h-9 w-9 rounded-full object-cover" /> : <div className="grid h-9 w-9 place-items-center rounded-full bg-primary/10">👤</div>}
                  {r.workPhotoUrl ? <img src={r.workPhotoUrl} alt="صورة العمل" loading="lazy" decoding="async" className="h-10 w-14 rounded-lg object-cover" /> : <div className="grid h-10 w-14 place-items-center rounded-lg bg-surface-2 text-[9px] text-muted-foreground">صورة العمل</div>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate">{r.type === "taxi" ? "رحلة تكسي" : "خدمة منزلية"}</div>
                  <div className="text-[10px] font-black text-primary">رقم الرحلة: {r.request_code || String(r.id).slice(0, 8).toUpperCase()}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{r.pickup_text || "—"}{r.dest_text ? " ← " + r.dest_text : ""}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {r.status === "pending"
                      ? "بانتظار"
                      : r.status === "searching"
                        ? "بحث"
                        : r.status === "accepted"
                          ? "مقبول"
                          : r.status === "in_progress"
                            ? "قيد التنفيذ"
                            : r.status === "completed"
                              ? "مكتمل"
                              : r.status === "cancelled"
                                ? "ملغي"
                                : r.status}
                  </div>
                  {(r.status === "cancelled" || r.cancelled_by) && <div className="mt-1 text-[10px] leading-5 text-muted-foreground">{r.status === "cancelled" ? "ألغى الرحلة" : "آخر اعتذار عن الرحلة"}: {!r.cancelled_by ? "النظام" : r.cancelled_by === r.customer_id ? "الزبون" : "السائق / مقدم الخدمة"} · السبب: {r.cancellation_reason || "غير مسجل"}</div>}
                  </div>
                {r.price_estimate && (
                  <div className="text-left">
                    <div className="font-black text-sm">
                      {Number(r.price_estimate).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-muted-foreground">د.ع</div>
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
        {hasMore ? <button type="button" disabled={loadingMore} onClick={loadMore} className="mt-4 w-full rounded-xl border border-primary px-4 py-3 text-sm font-black text-primary disabled:opacity-50">{loadingMore ? "جارٍ تحميل المزيد..." : "تحميل 20 طلباً إضافياً"}</button> : null}
      </div>
    </MobileShell>
  );
}
