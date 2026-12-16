"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { facilityMatchesSearch } from "@/lib/maps";
import type {
  GlobalSearchCoachItem,
  GlobalSearchFacilityItem,
  GlobalSearchMemberItem,
} from "@/app/api/supabase/global-search/route";

interface GlobalSearchBarProps {
  variant?: "desktop" | "mobile";
  onNavigate?: () => void;
  autoFocus?: boolean;
}

export function GlobalSearchBar({
  variant = "desktop",
  onNavigate,
  autoFocus = false,
}: GlobalSearchBarProps) {
  const router = useRouter();
  const { facilities, coaches } = useCaptenly();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [remoteFacilities, setRemoteFacilities] = useState<GlobalSearchFacilityItem[]>([]);
  const [remoteCoaches, setRemoteCoaches] = useState<GlobalSearchCoachItem[]>([]);
  const [remoteMembers, setRemoteMembers] = useState<GlobalSearchMemberItem[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Nationwide debounced backend search (facilities + coaches + public members)
  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setRemoteFacilities([]);
      setRemoteCoaches([]);
      setRemoteMembers([]);
      setLoadingRemote(false);
      return;
    }

    let cancelled = false;
    setLoadingRemote(true);
    const timer = setTimeout(() => {
      fetch(`/api/supabase/global-search?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.ok) return;
          setRemoteFacilities(Array.isArray(data.facilities) ? data.facilities : []);
          setRemoteCoaches(Array.isArray(data.coaches) ? data.coaches : []);
          setRemoteMembers(Array.isArray(data.members) ? data.members : []);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoadingRemote(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  // Instant nationwide client match merged with remote DB results (zero city/radius lock)
  const mergedFacilities = useMemo<GlobalSearchFacilityItem[]>(() => {
    const ql = q.trim().toLowerCase();
    if (ql.length < 2) return [];
    const seen = new Set<string>();
    const out: GlobalSearchFacilityItem[] = [];

    for (const f of facilities) {
      if (f.sportSector === "fitness") continue;
      if (!facilityMatchesSearch(f, ql)) continue;
      seen.add(f.id);
      out.push({
        id: f.id,
        slug: f.slug,
        nameAr: f.nameAr,
        city: f.city,
        governorate: f.governorate,
        isVerified: f.supplyStatus === "verified_active",
        heroImage: f.heroImage,
        href: `/academy/${f.slug}`,
      });
      if (out.length >= 5) break;
    }

    for (const rf of remoteFacilities) {
      if (out.length >= 6) break;
      if (seen.has(rf.id)) continue;
      seen.add(rf.id);
      out.push(rf);
    }
    return out;
  }, [q, facilities, remoteFacilities]);

  const mergedCoaches = useMemo<GlobalSearchCoachItem[]>(() => {
    const ql = q.trim().toLowerCase();
    if (ql.length < 2) return [];
    const seen = new Set<string>();
    const out: GlobalSearchCoachItem[] = [];

    for (const c of coaches) {
      if (c.sportSector === "fitness") continue;
      const hay = `${c.fullNameAr} ${c.titleAr} ${c.city} ${c.governorate} ${c.SingleCoachId}`.toLowerCase();
      if (!hay.includes(ql)) continue;
      seen.add(c.id);
      out.push({
        id: c.id,
        slug: c.slug,
        fullNameAr: c.fullNameAr,
        titleAr: c.titleAr,
        city: c.city,
        isVerified: Boolean(c.isVerifiedCoach),
        avatarUrl: c.avatarUrl,
        href: `/c/${c.slug}`,
      });
      if (out.length >= 5) break;
    }

    for (const rc of remoteCoaches) {
      if (out.length >= 6) break;
      if (seen.has(rc.id)) continue;
      seen.add(rc.id);
      out.push(rc);
    }
    return out;
  }, [q, coaches, remoteCoaches]);

  const showDropdown = open && q.trim().length >= 2;
  const totalResults =
    mergedFacilities.length + mergedCoaches.length + remoteMembers.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setOpen(false);
    onNavigate?.();
    router.push(q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : "/explore");
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <form
        onSubmit={submit}
        className="w-full min-w-0 flex items-center bg-canvas-alabaster rounded-full px-3.5 py-1.5 border border-border-hairline focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 focus-within:bg-surface-card transition-all"
      >
        <Icon name="search" className="text-outline ml-2 text-[17px] shrink-0" />
        <input
          autoFocus={autoFocus}
          aria-label="ابحث عن أي نادي، أكاديمية، كابتن، أو عضو في مصر"
          value={q}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          className="w-full min-w-0 bg-transparent border-0 outline-none focus:outline-none font-body-compact text-[13px] text-on-surface placeholder:text-on-surface-variant px-1"
          placeholder="ابحث عن نادي، أكاديمية، كابتن، أو عضو في كل مصر..."
          type="text"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label="مسح البحث"
            className="text-outline hover:text-primary px-1 cursor-pointer"
          >
            <Icon name="close" className="text-[15px]" />
          </button>
        )}
        {variant === "desktop" && (
          <Link
            href="/explore?filters=1"
            onClick={() => setOpen(false)}
            aria-label="فتح الفلاتر المتقدمة"
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface-card border border-border-hairline text-on-surface-variant rounded-full font-micro-caption text-[11px] font-bold shrink-0 hover:bg-lime-tint hover:text-primary transition-colors"
          >
            <Icon name="tune" className="text-[13px]" />
            <span>الفلاتر</span>
          </Link>
        )}
      </form>

      {showDropdown && (
        <div className="absolute top-full inset-x-0 mt-2 z-50 rounded-3xl bg-surface-card border border-outline-variant shadow-2xl overflow-hidden max-h-[75vh] overflow-y-auto p-3 space-y-3">
          <div className="flex items-center justify-between px-2 text-[11px] font-bold text-primary">
            <span className="inline-flex items-center gap-1">
              <Icon name="public" className="text-[14px]" />
              <span>بحث شامل على مستوى كل مصر</span>
            </span>
            {loadingRemote && <span className="text-on-surface-variant">جاري البحث...</span>}
          </div>

          {mergedFacilities.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-extrabold text-on-surface-variant">
                الأندية والأكاديميات والمسابح ({mergedFacilities.length})
              </div>
              {mergedFacilities.map((f) => (
                <Link
                  key={f.id}
                  href={f.href}
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl hover:bg-lime-tint/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
                      <Icon name="pool" className="text-[17px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-on-surface truncate flex items-center gap-1">
                        <span className="truncate">{f.nameAr}</span>
                        {f.isVerified && <Icon name="verified" className="text-primary text-[14px] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {f.city}
                        {f.governorate && f.governorate !== f.city ? ` • ${f.governorate}` : ""}
                      </div>
                    </div>
                  </div>
                  <Icon name="chevron_left" className="text-[16px] text-on-surface-variant shrink-0" />
                </Link>
              ))}
            </div>
          )}

          {mergedCoaches.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-extrabold text-on-surface-variant">
                الكباتن والمدربون ({mergedCoaches.length})
              </div>
              {mergedCoaches.map((c) => (
                <Link
                  key={c.id}
                  href={c.href}
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl hover:bg-lime-tint/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-bold text-xs overflow-hidden">
                      {c.avatarUrl ? (
                        <img src={c.avatarUrl} alt={c.fullNameAr} className="w-full h-full object-cover" />
                      ) : (
                        <Icon name="sports" className="text-[17px]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-on-surface truncate flex items-center gap-1">
                        <span className="truncate">{c.fullNameAr}</span>
                        {c.isVerified && <Icon name="verified" className="text-primary text-[14px] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {c.titleAr} • {c.city}
                      </div>
                    </div>
                  </div>
                  <Icon name="chevron_left" className="text-[16px] text-on-surface-variant shrink-0" />
                </Link>
              ))}
            </div>
          )}

          {remoteMembers.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-extrabold text-on-surface-variant">
                حسابات الأعضاء على المنصة ({remoteMembers.length})
              </div>
              {remoteMembers.map((m) => (
                <Link
                  key={m.id}
                  href={m.href}
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl hover:bg-lime-tint/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-canvas-alabaster border border-outline-variant text-on-surface-variant flex items-center justify-center shrink-0 overflow-hidden">
                      {m.avatarUrl ? (
                        <img src={m.avatarUrl} alt={m.displayNameAr} className="w-full h-full object-cover" />
                      ) : (
                        <Icon name="person" className="text-[16px]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-on-surface truncate">{m.displayNameAr}</div>
                      <div className="text-[10px] text-on-surface-variant">
                        {m.roleLabelAr} • {m.city}
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-canvas-alabaster border border-outline-variant text-[10px] font-bold text-primary shrink-0">
                    {m.roleLabelAr}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {!loadingRemote && totalResults === 0 && (
            <div className="p-3 text-center text-xs text-on-surface-variant">
              لم نجد نتائج مطابقة محلياً — اضغط عرض الكل للبحث في خرائط Google على مستوى مصر.
            </div>
          )}

          <button
            type="button"
            onClick={submit}
            className="w-full py-2.5 rounded-2xl bg-primary hover:bg-tertiary text-on-primary text-xs font-extrabold transition-colors cursor-pointer"
          >
            عرض كل نتائج «{q.trim()}» في كل مصر ←
          </button>
        </div>
      )}
    </div>
  );
}
