"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import type { EditorialArticle } from "@/types/captenly";

export function ScreenLoadingSkeleton({
  cards = 3,
  columnsClass = "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
  label = "جاري تحميل البيانات...",
}: {
  cards?: number;
  columnsClass?: string;
  label?: string;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="flex flex-col gap-3">
      <div className={`grid ${columnsClass} gap-4`}>
        {Array.from({ length: cards }).map((_, idx) => (
          <article
            key={idx}
            className="bg-surface-card border border-border-hairline rounded-xl overflow-hidden flex flex-col justify-between animate-pulse"
          >
            <div>
              <div className="h-40 bg-surface-container" />
              <div className="p-4 flex flex-col gap-3">
                <div className="w-24 h-5 rounded-full bg-surface-container" />
                <div className="w-3/4 h-5 rounded-md bg-surface-container" />
                <div className="w-1/2 h-4 rounded-md bg-surface-container-low" />
              </div>
            </div>
            <div className="px-4 pb-4 pt-3 border-t border-border-hairline flex items-center justify-between">
              <div className="w-24 h-8 rounded-full bg-surface-container" />
              <div className="flex gap-1.5">
                <div className="w-8 h-8 rounded-full bg-surface-container" />
                <div className="w-8 h-8 rounded-full bg-surface-container" />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function ScreenEmptyState({
  icon = "inbox",
  titleAr,
  descriptionAr,
  actionLabelAr,
  actionHref,
  onAction,
  secondaryLabelAr,
  secondaryHref,
  onSecondaryAction,
}: {
  icon?: string;
  titleAr: string;
  descriptionAr: string;
  actionLabelAr?: string;
  actionHref?: string;
  onAction?: () => void;
  secondaryLabelAr?: string;
  secondaryHref?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="rounded-xl bg-surface-card border border-border-hairline p-6 lg:p-8 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-14 h-14 rounded-2xl bg-lime-tint text-primary flex items-center justify-center border border-primary/15">
        <Icon name={icon} className="text-[26px]" />
      </div>
      <div className="max-w-md flex flex-col gap-1">
        <h3 className="font-card-title text-card-title text-on-surface">{titleAr}</h3>
        <p className="font-body-compact text-body-compact text-on-surface-variant leading-relaxed">
          {descriptionAr}
        </p>
      </div>
      {(actionLabelAr || secondaryLabelAr) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {actionLabelAr && actionHref ? (
            <Link
              href={actionHref}
              className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label transition-colors"
            >
              {actionLabelAr}
            </Link>
          ) : actionLabelAr && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label transition-colors"
            >
              {actionLabelAr}
            </button>
          ) : null}

          {secondaryLabelAr && secondaryHref ? (
            <Link
              href={secondaryHref}
              className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-lime-tint text-on-surface hover:text-primary border border-border-hairline font-badge-label transition-colors"
            >
              {secondaryLabelAr}
            </Link>
          ) : secondaryLabelAr && onSecondaryAction ? (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-lime-tint text-on-surface hover:text-primary border border-border-hairline font-badge-label transition-colors"
            >
              {secondaryLabelAr}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function ScreenErrorBanner({
  messageAr = "تعذر تحميل البيانات. جرّب تاني",
  onRetry,
  retryLabelAr = "إعادة المحاولة",
}: {
  messageAr?: string;
  onRetry?: () => void;
  retryLabelAr?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl bg-error-container/50 border border-status-danger/25 p-4 lg:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-surface-card text-status-danger flex items-center justify-center shrink-0 border border-status-danger/20">
          <Icon name="warning" className="text-[20px]" />
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="font-card-title-sm text-on-error-container">{messageAr}</p>
          <p className="font-micro-caption text-on-error-container/80">
            تحقق من اتصال الإنترنت أو أعد المحاولة الآن.
          </p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-full bg-surface-card hover:bg-lime-tint text-on-surface hover:text-primary border border-border-hairline font-badge-label inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Icon name="refresh" className="text-[15px]" />
          <span>{retryLabelAr}</span>
        </button>
      )}
    </div>
  );
}

export function ArticleCard({
  article,
  isSaved,
  onToggleSave,
  onShare,
}: {
  article: EditorialArticle;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onShare?: () => void;
}) {
  return (
    <article className="bg-surface-card border border-border-hairline rounded-xl overflow-hidden flex flex-col justify-between h-full hover:border-primary/35 transition-colors">
      <div>
        <Link href={`/magazine/${article.slug}`} className="block relative h-40 bg-lime-tint overflow-hidden">
          {article.imageUrl ? (
            <CaptenlyImage
              src={article.imageUrl}
              alt={article.titleAr}
              fill
              sizes="(max-width: 768px) 100vw, 380px"
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-primary">
              <Icon name="menu_book" className="text-[28px]" />
              <span className="font-micro-caption text-on-surface-variant">المجلة الرياضية</span>
            </div>
          )}
        </Link>
        <div className="p-4 flex flex-col gap-2">
          <span className="self-start px-2.5 py-0.5 rounded-full bg-lime-tint text-primary font-badge-label text-[11px]">
            {article.categoryAr}
          </span>
          <Link href={`/magazine/${article.slug}`} className="hover:text-primary transition-colors">
            <h3 className="font-card-title text-card-title text-on-surface leading-snug line-clamp-2">
              {article.titleAr}
            </h3>
          </Link>
          <p className="font-body-compact text-on-surface-variant line-clamp-2">
            {article.excerptAr}
          </p>
        </div>
      </div>

      <footer className="px-4 pb-4 pt-3 border-t border-border-hairline flex items-center justify-between gap-2">
        <Link
          href={`/magazine/${article.slug}`}
          className="font-badge-label text-primary hover:text-tertiary inline-flex items-center gap-1"
        >
          <span>اقرأ المقال</span>
          <Icon name="chevron_left" className="text-[15px]" />
        </Link>
        {(onToggleSave || onShare) && (
          <div className="flex items-center gap-1.5">
            {onToggleSave && (
              <button
                type="button"
                onClick={onToggleSave}
                aria-label={isSaved ? "إزالة المقال من المحفوظات" : "حفظ المقال"}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  isSaved
                    ? "bg-primary border-primary text-on-primary"
                    : "border-outline-variant text-on-surface-variant hover:text-primary"
                }`}
              >
                <Icon name={isSaved ? "bookmark" : "bookmark_border"} className="text-[15px]" />
              </button>
            )}
            {onShare && (
              <button
                type="button"
                onClick={onShare}
                aria-label="مشاركة المقال"
                className="w-8 h-8 rounded-full border border-outline-variant text-on-surface-variant hover:text-primary flex items-center justify-center transition-colors"
              >
                <Icon name="share" className="text-[15px]" />
              </button>
            )}
          </div>
        )}
      </footer>
    </article>
  );
}
