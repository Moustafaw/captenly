"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";

export default function Desktop7() {
  const {
    notifications,
    markNotificationAsRead,
    unreadNotificationsCount,
    isAuthenticated,
    storageHydrated,
  } = useCaptenly();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const visible = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !n.isRead);
    return notifications;
  }, [notifications, filter]);

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="يرجى إنشاء حساب أو تسجيل الدخول لمتابعة الإشعارات"
        descriptionAr="احصل على تنبيهات فورية عند تفعيل باقاتك، مواعيد حصصك الـ QR، أو تحديثات الأكاديميات بمجرد تسجيل الدخول."
      />
    );
  }

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-body-default text-on-surface antialiased min-h-screen pt-6 pb-16">
      <div className="max-w-[920px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-space-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-hero-headline text-[28px] text-dark-slate">
              مركز الإشعارات والتنبيهات ({unreadNotificationsCount} غير مقروء)
            </h1>
            <p className="font-body-compact text-text-muted mt-1">
              تنبيهات تفعيل الباقات، الحصص الأوفلاين المتزامنة، وإصدار الشارات الخضراء
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-4 py-2 rounded-full text-xs font-bold border transition-colors ${
                filter === "all"
                  ? "bg-dark-slate text-electric-volt border-dark-slate"
                  : "bg-surface-card text-text-muted border-border-hairline hover:text-dark-slate"
              }`}
            >
              الكل ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`px-4 py-2 rounded-full text-xs font-bold border transition-colors ${
                filter === "unread"
                  ? "bg-dark-slate text-electric-volt border-dark-slate"
                  : "bg-surface-card text-text-muted border-border-hairline hover:text-dark-slate"
              }`}
            >
              غير مقروءة ({unreadNotificationsCount})
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {!storageHydrated && notifications.length === 0 ? (
            <ScreenLoadingSkeleton
              cards={3}
              columnsClass="grid-cols-1"
              label="جاري تحميل الإشعارات والتنبيهات..."
            />
          ) : visible.length === 0 ? (
            <ScreenEmptyState
              icon="notifications"
              titleAr={
                filter === "unread"
                  ? "لا توجد إشعارات غير مقروءة حالياً"
                  : "لا توجد إشعارات في حسابك حالياً"
              }
              descriptionAr="ستظهر هنا تنبيهات تفعيل الباقات، الحصص المسجلة، وتحديثات التوثيق فور توفرها."
              actionLabelAr={filter === "unread" ? "عرض كل الإشعارات" : "العودة للوحة الحساب"}
              onAction={filter === "unread" ? () => setFilter("all") : undefined}
              actionHref={filter === "unread" ? undefined : "/explore"}
            />
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                onClick={() => markNotificationAsRead(n.id)}
                className={`rounded-2xl p-5 shadow-card border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer ${
                  n.isRead
                    ? "bg-surface-card border-border-hairline"
                    : "bg-lime-tint/35 border-primary/35"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-lime-tint text-primary flex items-center justify-center shrink-0">
                    <Icon name="notifications" className="text-[19px]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-card-title-sm text-dark-slate">{n.titleAr}</h3>
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-primary" />}
                    </div>
                    <p className="text-xs text-text-muted mt-1 leading-relaxed">{n.messageAr}</p>
                    <span className="text-[11px] text-outline block mt-1">{n.timeAr}</span>
                  </div>
                </div>

                {n.actionHref && (
                  <Link
                    href={n.actionHref}
                    className="px-4 py-2 rounded-full bg-dark-slate hover:bg-deep-carbon text-electric-volt text-xs font-bold shrink-0 w-fit transition-colors"
                  >
                    {n.actionLabelAr || "فتح"}
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
