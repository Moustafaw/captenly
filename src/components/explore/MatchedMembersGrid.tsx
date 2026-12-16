"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import type { GlobalSearchMemberItem } from "@/app/api/supabase/global-search/route";

export function MatchedMembersGrid({
  members,
  compact = false,
}: {
  members: GlobalSearchMemberItem[];
  compact?: boolean;
}) {
  if (members.length === 0) return null;

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex items-center gap-2 px-1">
        <Icon name="person_search" className="text-[17px] text-primary" />
        <h2 className="font-card-title-sm text-dark-slate text-xs md:text-sm">
          حسابات الأعضاء المطابقة على المنصة ({members.length})
        </h2>
      </div>
      <div
        className={
          compact
            ? "grid grid-cols-1 gap-2"
            : "grid grid-cols-1 md:grid-cols-2 gap-gutter-desktop"
        }
      >
        {members.map((m) => (
          <Link
            key={m.id}
            href={m.href}
            className="rounded-2xl bg-surface-card border border-border-hairline p-3.5 shadow-xs hover:border-primary/40 transition-colors flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-lime-tint text-primary border border-primary/20 flex items-center justify-center shrink-0 overflow-hidden">
                {m.avatarUrl ? (
                  <img
                    src={m.avatarUrl}
                    alt={m.displayNameAr}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Icon name="person" className="text-[19px]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-dark-slate truncate">
                  {m.displayNameAr}
                </div>
                <div className="text-[11px] text-on-surface-variant truncate">
                  {m.roleLabelAr} • {m.city}
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-canvas-alabaster border border-outline-variant text-[10px] font-bold text-primary shrink-0">
              {m.roleLabelAr}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
