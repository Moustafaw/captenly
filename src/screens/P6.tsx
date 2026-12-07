"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { FacilityCard, FacilityImageOrFallback } from "@/components/editorial/FacilityCard";
import { VerifiedCoachCard } from "@/components/editorial/VerifiedCoachCard";
import { DemandRadarFallback } from "@/components/editorial/DemandRadarFallback";
import {
  ScreenErrorBanner,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";
import { CaptenlyGoogleMap } from "@/components/maps/CaptenlyGoogleMap";
import {
  EGYPT_CITY_PRESETS,
  cleanPublicAddressAr,
  facilityMatchesCity,
  facilityMatchesSearch,
  getFacilityDistanceKm,
} from "@/lib/maps";
import { partitionFacilities3Tier } from "@/lib/hybridDiscovery";
import { filterAndSortExploreCoaches } from "@/lib/coachSearch";
import { getFacilityStartingPriceEgp } from "@/lib/facilityPricing";
import type { Facility } from "@/types/captenly";

function Phone6Inner() {
  const pathname = usePathname() || "/explore";
  const searchParams = useSearchParams();
  const {
    facilities,
    coaches,
    smartFilters,
    updateSmartFilters,
    resetSmartFilters,
    setFilterModalOpen,
    compareFacilityIds,
    userLocation,
    placesHydrating,
    mergeExternalPlacesFacilities,
  } = useCaptenly();

  const isPoolsRoute = pathname.startsWith("/pools");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [selectedMapId, setSelectedMapId] = useState<string>(facilities[0]?.id || "");
  const [toast, setToast] = useState<string | null>(null);
  const [googlePlacesResults, setGooglePlacesResults] = useState<Facility[]>([]);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState(false);
  const [placesRetryNonce, setPlacesRetryNonce] = useState(0);

  useEffect(() => {
    const q = searchParams?.get("q");
    const sport = searchParams?.get("sport");
    const ladies = searchParams?.get("ladies");
    const city = searchParams?.get("city");
    const filtersOpen = searchParams?.get("filters");
    const patch: Partial<typeof smartFilters> = {};
    if (q !== null) {
      patch.searchQuery = q;
      if (q.trim() && !city) patch.city = "الكل";
    }
    if (sport === "swimming" || sport === "fitness" || sport === "all") patch.sportCategory = sport;
    if (isPoolsRoute && !sport) patch.sportCategory = "swimming";
    if (city) patch.city = city;
    if (ladies === "1") patch.ladiesOnly = true;
    if (Object.keys(patch).length > 0) updateSmartFilters(patch);
    if (filtersOpen === "1") setFilterModalOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isPoolsRoute]);

  // Hybrid Google Places search on query or city selection
  useEffect(() => {
    const q = smartFilters.searchQuery.trim();
    const city = smartFilters.city;
    if (q.length < 2 && city === "الكل" && !userLocation.isSpecified) {
      setGooglePlacesResults([]);
      setPlacesLoading(false);
      return;
    }

    let cancelled = false;
    setPlacesLoading(true);
    setPlacesError(false);
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (q) {
        params.set("q", q);
        params.set("scope", "egypt");
      } else if (city && city !== "الكل") {
        params.set("city", city);
        if (city === userLocation.city) {
          params.set("lat", String(userLocation.lat));
          params.set("lng", String(userLocation.lng));
          if (smartFilters.maxDistanceKm > 0) {
            params.set("radius", String(smartFilters.maxDistanceKm));
          }
        } else {
          const preset = EGYPT_CITY_PRESETS.find((p) => p.city === city);
          if (preset) {
            params.set("lat", String(preset.lat));
            params.set("lng", String(preset.lng));
          }
        }
      } else if (userLocation.isSpecified) {
        params.set("lat", String(userLocation.lat));
        params.set("lng", String(userLocation.lng));
        if (smartFilters.maxDistanceKm > 0) {
          params.set("radius", String(smartFilters.maxDistanceKm));
        }
      } else {
        params.set("scope", "egypt");
      }

      fetch(`/api/places/search?${params.toString()}`)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (cancelled) return;
          const places = Array.isArray(data?.places) ? (data.places as Facility[]) : [];
          setGooglePlacesResults(places);
          if (places.length > 0) {
            mergeExternalPlacesFacilities(places);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setGooglePlacesResults([]);
            setPlacesError(true);
          }
        })
        .finally(() => {
          if (!cancelled) setPlacesLoading(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smartFilters.searchQuery, smartFilters.city, smartFilters.maxDistanceKm, userLocation.isSpecified, userLocation.city, userLocation.lat, userLocation.lng, placesRetryNonce]);

  const filtered = useMemo(() => {
    const q = smartFilters.searchQuery.trim().toLowerCase();
    const list = facilities.filter((f) => {
      if (q) {
        if (!facilityMatchesSearch(f, q)) return false;
      } else if (smartFilters.city !== "الكل") {
        if (!facilityMatchesCity(f, smartFilters.city)) return false;
      }
      if (f.sportSector === "fitness") return false;
      if (smartFilters.heatedOnly && !f.poolSpecs?.isHeatedWinter) return false;
      if (smartFilters.ladiesOnly && !f.poolSpecs?.hasLadiesOnlySlots) return false;
      if (smartFilters.lifeguardOnly && !f.poolSpecs?.hasEdlfLifeguard) return false;
      const basePrice = getFacilityStartingPriceEgp(f);
      if (basePrice > 0 && basePrice > smartFilters.maxPriceEgp) return false;
      if (
        userLocation.isSpecified &&
        smartFilters.maxDistanceKm > 0 &&
        getFacilityDistanceKm(f, userLocation) > smartFilters.maxDistanceKm
      ) {
        return false;
      }
      return true;
    });

    const mergedList = [...list];
    if (!smartFilters.heatedOnly && !smartFilters.ladiesOnly && !smartFilters.lifeguardOnly && googlePlacesResults.length > 0) {
      const seenIds = new Set(mergedList.map((f) => f.id));
      for (const ext of googlePlacesResults) {
        if (seenIds.has(ext.id)) continue;
        if (
          userLocation.isSpecified &&
          smartFilters.maxDistanceKm > 0 &&
          getFacilityDistanceKm(ext, userLocation) > smartFilters.maxDistanceKm
        ) {
          continue;
        }
        mergedList.push(ext);
      }
    }

    if (smartFilters.sortBy === "price_asc") {
      return [...mergedList].sort(
        (a, b) =>
          (getFacilityStartingPriceEgp(a) || 9999) -
          (getFacilityStartingPriceEgp(b) || 9999)
      );
    }
    if (smartFilters.sortBy === "nearest" && userLocation.isSpecified) {
      return [...mergedList].sort(
        (a, b) =>
          getFacilityDistanceKm(a, userLocation) - getFacilityDistanceKm(b, userLocation)
      );
    }
    return [...mergedList].sort((a, b) => b.rating - a.rating);
  }, [facilities, googlePlacesResults, smartFilters, userLocation]);

  const partitioned = useMemo(
    () =>
      partitionFacilities3Tier(filtered, 0, {
        ...userLocation,
        maxDistanceKm: userLocation.isSpecified ? smartFilters.maxDistanceKm : undefined,
      }),
    [filtered, userLocation, smartFilters.maxDistanceKm]
  );

  const matchingCoaches = useMemo(
    () => filterAndSortExploreCoaches(coaches, smartFilters, userLocation),
    [coaches, smartFilters, userLocation]
  );

  const activeMapFac = filtered.find((f) => f.id === selectedMapId) || filtered[0];

  return (
    <div className="screen-root bg-[#F7F9FA] font-body-default text-[#0F172A] min-h-screen px-margin pt-4 pb-24 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-section-title-mobile text-[#0F172A]">
            {isPoolsRoute ? "المسابح ومدارس السباحة" : "استكشف المسابح والأكاديميات"} ({filtered.length})
          </h1>
          <p className="text-[11px] text-[#64748B]">مقارنة شفافة للمسابح والمدربين المعتمدين</p>
        </div>

        <div className="flex items-center bg-white p-1 rounded-full shadow-xs border border-[#0F172A]/8 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors ${
              viewMode === "list" ? "bg-[#1D6E7D] text-white" : "text-[#64748B]"
            }`}
          >
            القائمة
          </button>
          <button
            type="button"
            onClick={() => setViewMode("map")}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors ${
              viewMode === "map" ? "bg-[#1D6E7D] text-white" : "text-[#64748B]"
            }`}
          >
            الخريطة
          </button>
        </div>
      </div>

      {/* Search + Smart Filters */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center bg-white rounded-full px-3.5 py-2 shadow-xs border border-[#0F172A]/8 focus-within:border-[#1D6E7D]">
          <Icon name="search" className="text-[#64748B] ml-1.5 text-[16px]" />
          <input
            aria-label="ابحث بالاسم أو المنطقة"
            value={smartFilters.searchQuery}
            onChange={(e) => updateSmartFilters({ searchQuery: e.target.value })}
            placeholder="ابحث بالاسم أو المنطقة..."
            className="w-full bg-transparent outline-none text-xs text-[#0F172A] placeholder:text-[#475569]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterModalOpen(true)}
          className="px-3.5 py-2 rounded-full bg-[#1D6E7D] text-white text-xs font-bold flex items-center gap-1 shrink-0 shadow-xs"
        >
          <Icon name="tune" className="text-[15px]" />
          <span>فلاتر</span>
        </button>
      </div>

      {compareFacilityIds.length > 0 && (
        <div className="flex items-center justify-end pb-1">
          <Link
            href="/compare"
            className="shrink-0 px-3.5 py-1.5 rounded-full bg-[#EAF4F8] border border-[#1D6E7D]/15 text-[#1D6E7D] text-[11px] font-extrabold inline-flex items-center gap-1"
          >
            <Icon name="compare_arrows" className="text-[14px]" />
            <span>قارن ({compareFacilityIds.length} من 4)</span>
          </Link>
        </div>
      )}

      {toast && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
          {toast}
        </div>
      )}

      {placesError && (
        <ScreenErrorBanner
          messageAr="تعذر تحميل نتائج دليل الأماكن من خرائط Google حالياً."
          onRetry={() => setPlacesRetryNonce((n) => n + 1)}
        />
      )}

      {(placesLoading || placesHydrating) && (
        <div className="p-2.5 rounded-xl bg-surface-card border border-border-hairline text-xs font-bold text-on-surface-variant flex items-center gap-2">
          <Icon name="travel_explore" className="text-[16px] text-primary animate-pulse" />
          <span>
            {userLocation.isSpecified
              ? `جاري البحث في مسابح خرائط Google القريبة من ${userLocation.city}...`
              : "جاري استكشاف مسابح وأكاديميات مصر على خرائط Google..."}
          </span>
        </div>
      )}

      {filtered.length === 0 && matchingCoaches.length === 0 && (placesLoading || placesHydrating) ? (
        <ScreenLoadingSkeleton cards={2} columnsClass="grid-cols-1" />
      ) : filtered.length === 0 && matchingCoaches.length === 0 ? (
        <DemandRadarFallback queryText={smartFilters.searchQuery} onResetFilters={resetSmartFilters} />
      ) : viewMode === "map" && filtered.length > 0 ? (
        <div className="flex flex-col gap-4">
          <div className="bg-surface-card rounded-2xl p-3.5 shadow-sm border border-surface-container">
            <CaptenlyGoogleMap
              facilities={filtered}
              selectedFacilityId={activeMapFac?.id}
              onSelectFacility={setSelectedMapId}
              userCoordinates={{ lat: userLocation.lat, lng: userLocation.lng }}
              heightClass="h-64"
            />
          </div>

          {activeMapFac && (
            <div className="bg-white rounded-[20px] p-4 shadow-[0_6px_24px_rgba(15,23,42,0.05)] border border-[#0F172A]/8 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <FacilityImageOrFallback
                  facility={activeMapFac}
                  compact
                  className="w-16 h-16 rounded-xl shrink-0"
                  imgClassName="w-16 h-16 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#1D6E7D]">
                    {cleanPublicAddressAr(activeMapFac.city)}
                    {cleanPublicAddressAr(activeMapFac.district)
                      ? ` • ${cleanPublicAddressAr(activeMapFac.district)}`
                      : ""}
                  </div>
                  <div className="font-card-title-sm text-[#0F172A] truncate">{activeMapFac.nameAr}</div>
                </div>
              </div>
              <Link
                href={`/academy/${activeMapFac.slug}`}
                className="w-full py-2.5 rounded-full bg-[#1D6E7D] hover:bg-[#155460] text-white text-xs font-extrabold text-center shadow-xs transition-colors"
              >
                فتح تفاصيل المنشأة ←
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {partitioned.featured.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-1.5 px-1">
                <Icon name="verified" className="text-[15px] text-deep-olive" />
                <h2 className="text-xs font-bold text-dark-slate">ترشيحات كابتنلي المختارة</h2>
              </div>
              <div className="flex flex-col gap-3">
                {partitioned.featured.map((fac) => (
                  <FacilityCard
                    key={fac.id}
                    facility={fac}
                    onSelectCompareFeedback={(msg) => {
                      setToast(msg);
                      setTimeout(() => setToast(null), 2800);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {partitioned.registered.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-1.5 px-1">
                <Icon name="pool" className="text-[15px] text-dark-slate" />
                <h2 className="text-xs font-bold text-dark-slate">
                  الحسابات المسجلة على كابتنلي ({partitioned.registered.length})
                </h2>
              </div>
              <div className="flex flex-col gap-4">
                {partitioned.registered.map((fac) => (
                  <FacilityCard
                    key={fac.id}
                    facility={fac}
                    onSelectCompareFeedback={(msg) => {
                      setToast(msg);
                      setTimeout(() => setToast(null), 2800);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {matchingCoaches.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-1.5 px-1">
                <Icon name="sports" className="text-[15px] text-dark-slate" />
                <h2 className="text-xs font-bold text-dark-slate">
                  الكباتن والمدربون المطابقون ({matchingCoaches.length})
                </h2>
              </div>
              <div className="flex flex-col gap-3">
                {matchingCoaches.map((coach) => (
                  <VerifiedCoachCard key={coach.id} coach={coach} />
                ))}
              </div>
            </div>
          )}

          {partitioned.unclaimedDirectory.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-1.5 px-1">
                <Icon name="explore" className="text-[15px] text-text-muted" />
                <h2 className="text-xs font-bold text-text-muted">
                  دليل الأماكن من خرائط Google — بدون أزرار تواصل ({partitioned.unclaimedDirectory.length})
                </h2>
              </div>
              <div className="flex flex-col gap-4">
                {partitioned.unclaimedDirectory.map((fac) => (
                  <FacilityCard
                    key={fac.id}
                    facility={fac}
                    onSelectCompareFeedback={(msg) => {
                      setToast(msg);
                      setTimeout(() => setToast(null), 2800);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Phone6() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas-alabaster p-6 text-center text-xs">جاري التحميل...</div>}>
      <Phone6Inner />
    </Suspense>
  );
}
