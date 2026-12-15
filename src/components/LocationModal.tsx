"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { LocationAutocompleteInput } from "@/components/maps/LocationAutocompleteInput";
import { InteractiveLocationMapPicker } from "@/components/maps/InteractiveLocationMapPicker";
import { calculateDistanceKm, EGYPT_CITY_PRESETS } from "@/lib/maps";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";

export function LocationModal() {
  const {
    userLocation,
    setUserCity,
    setUserCoordinates,
    resetLocationToAllEgypt,
    requestAutoGeolocation,
    locationModalOpen,
    setLocationModalOpen,
    smartFilters,
    updateSmartFilters,
  } = useCaptenly();

  const [selectedRadius, setSelectedRadius] = useState<number>(
    smartFilters.maxDistanceKm > 0 ? smartFilters.maxDistanceKm : 10
  );
  const [isLocating, setIsLocating] = useState<boolean>(false);

  useEffect(() => {
    if (locationModalOpen && smartFilters.maxDistanceKm > 0) {
      setSelectedRadius(smartFilters.maxDistanceKm);
    }
  }, [locationModalOpen, smartFilters.maxDistanceKm]);

  useEffect(() => {
    if (!locationModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLocationModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locationModalOpen, setLocationModalOpen]);

  useBackButtonDismiss(locationModalOpen, () => setLocationModalOpen(false), "location-modal");

  if (!locationModalOpen) return null;

  const CITIES_LIST = [
    { name: "المحلة الكبرى", gov: "الغربية" },
    { name: "طنطا", gov: "الغربية" },
    { name: "المنصورة", gov: "الدقهلية" },
    { name: "القاهرة", gov: "القاهرة" },
    { name: "الجيزة", gov: "الجيزة" },
    { name: "الإسكندرية", gov: "الإسكندرية" },
    { name: "الزقازيق", gov: "الشرقية" },
    { name: "شبين الكوم", gov: "المنوفية" },
    { name: "دمياط", gov: "دمياط" },
  ];

  const handleCitySelect = (city: string, gov: string) => {
    setUserCity(city, gov);
    updateSmartFilters({
      city: "الكل",
      sortBy: "nearest",
      maxDistanceKm: selectedRadius,
    });
  };

  const handlePickMapPoint = (lat: number, lng: number) => {
    let nearestPreset = EGYPT_CITY_PRESETS[0];
    let minPresetDist = Number.MAX_SAFE_INTEGER;
    for (const p of EGYPT_CITY_PRESETS) {
      const d = calculateDistanceKm(lat, lng, p.lat, p.lng);
      if (d < minPresetDist) {
        minPresetDist = d;
        nearestPreset = p;
      }
    }
    const nearPreset = minPresetDist <= 28;
    setUserCoordinates({
      lat,
      lng,
      city: nearPreset ? nearestPreset.city : "موقع محدد على الخريطة",
      governorate: nearPreset ? nearestPreset.governorate : "مصر",
    });
    updateSmartFilters({ city: "الكل", sortBy: "nearest" });
  };

  const handleAutoLocate = async () => {
    setIsLocating(true);
    await requestAutoGeolocation();
    updateSmartFilters({ city: "الكل", sortBy: "nearest" });
    setTimeout(() => {
      setIsLocating(false);
    }, 600);
  };

  return (
    <div
      data-testid="location-modal"
      role="dialog"
      aria-modal="true"
      aria-label="تحديد النطاق والموقع الجغرافي"
      onClick={(e) => {
        if (e.target === e.currentTarget) setLocationModalOpen(false);
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-deep-carbon/60 backdrop-blur-sm animate-fade-in"
      dir="rtl"
    >
      <div className="relative w-full max-w-lg bg-surface-card rounded-3xl shadow-2xl overflow-hidden border border-outline-variant flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-outline-variant flex items-center justify-between bg-canvas-alabaster">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-lime-tint text-primary flex items-center justify-center border border-primary/20">
              <Icon name="location_on" className="text-[20px]" />
            </div>
            <div>
              <h3 className="font-card-title text-card-title text-on-surface">
                تحديد النطاق والموقع الجغرافي
              </h3>
              <p className="text-micro-caption text-on-surface-variant">
                استكشف الأكاديميات والمسابح الأقرب لخط سيرك
              </p>
            </div>
          </div>
          <button
            onClick={() => setLocationModalOpen(false)}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-surface-card text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors border border-outline-variant cursor-pointer"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Smart Google Places / City Search */}
          <LocationAutocompleteInput
            initialValue=""
            hideQuickCities
            onSelectLocation={(loc) => {
              setUserCoordinates({
                city: loc.city,
                governorate: loc.governorate,
                lat: loc.lat,
                lng: loc.lng,
              });
              updateSmartFilters({ city: "الكل", sortBy: "nearest" });
            }}
          />

          {/* Auto GPS Button */}
          <button
            onClick={handleAutoLocate}
            disabled={isLocating}
            className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-lime-tint/70 hover:bg-lime-tint text-primary transition-colors border border-primary/20 font-bold cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Icon name="near_me" className="text-[20px]" />
              <div className="text-right">
                <span className="block text-body-compact font-bold">
                  {isLocating ? "جاري تحديد موقعك بدقة..." : "تحديد موقعي التلقائي (GPS)"}
                </span>
                <span className="block text-micro-caption text-primary/80">
                  حساب المسافة والترشيح التلقائي لأقرب المسابح والأكاديميات
                </span>
              </div>
            </div>
            <Icon name="chevron_left" className="text-[18px]" />
          </button>

          {/* Interactive Google Map Pin Picker */}
          <InteractiveLocationMapPicker
            lat={userLocation.lat}
            lng={userLocation.lng}
            cityLabel={userLocation.city}
            onPickCoordinates={handlePickMapPoint}
            heightClass="h-44"
          />

          {/* Current Selection Status Banner */}
          <div className="p-4 rounded-2xl border bg-canvas-alabaster border-outline-variant text-on-surface">
            <div className="flex items-start gap-3">
              <Icon
                name={userLocation.isSpecified ? "verified" : "public"}
                className="text-[20px] shrink-0 mt-0.5 text-primary"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-card-title-sm">
                    {userLocation.isSpecified
                      ? `${userLocation.city} (${userLocation.governorate})`
                      : "نطاق البحث: كل مصر (غير محدد)"}
                  </span>
                  <span className="text-primary text-micro-caption font-extrabold">
                    {userLocation.isSpecified ? "• بحث جغرافي نشط ✓" : "• عرض متنوع من المحافظات"}
                  </span>
                </div>
                <p className="text-micro-caption leading-relaxed text-on-surface-variant">
                  {userLocation.isSpecified
                    ? `يتم ترتيب المسابح والأكاديميات المسجلة ونتائج خرائط Google تلقائياً حسب الأقرب لإحداثياتك الحالية${
                        userLocation.distanceKm > 0 ? ` (أقرب منشأة: ${userLocation.distanceKm} كم)` : ""
                      }.`
                    : "لم تحدد مدينة أو نطاقاً بعد، لذلك تعرض المنصة منشآت عشوائية ومتنوعة من مختلف محافظات مصر. يمكنك تفعيل GPS أو البحث عن منطقتك أو اختيار نقطة على الخريطة."}
                </p>
              </div>
            </div>
          </div>

          {/* Quick Cities Grid */}
          <div>
            <label className="block text-body-compact font-bold text-on-surface mb-2">
              اختر مدينتك مباشرة:
            </label>
            <div data-testid="quick-cities-grid" className="grid grid-cols-3 gap-2">
              {CITIES_LIST.map((c) => {
                const isSelected = userLocation.city.includes(c.name);
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => handleCitySelect(c.name, c.gov)}
                    className={`p-2.5 rounded-xl text-center text-body-compact font-cairo transition-all border cursor-pointer ${
                      isSelected
                        ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                        : "bg-surface-card hover:bg-canvas-alabaster text-on-surface border-outline-variant"
                    }`}
                  >
                    <span className="block truncate">{c.name}</span>
                    <span className="block text-[10px] opacity-75 truncate mt-0.5">{c.gov}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Distance Radius Selector */}
          <div className="p-4 rounded-2xl bg-canvas-alabaster border border-outline-variant space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-body-compact font-bold text-on-surface">
                نطاق البحث الجغرافي الأقصى:
              </span>
              <span className="text-body-compact font-extrabold text-primary">
                {selectedRadius} كم
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 pt-1">
              {[2, 5, 10, 25].map((rad) => (
                <button
                  key={rad}
                  type="button"
                  onClick={() => {
                    setSelectedRadius(rad);
                    updateSmartFilters({ maxDistanceKm: rad, sortBy: "nearest" });
                  }}
                  className={`py-1.5 rounded-lg text-micro-caption font-bold border transition-all cursor-pointer ${
                    selectedRadius === rad
                      ? "bg-primary text-on-primary border-primary"
                      : "bg-surface-card text-on-surface border-outline-variant hover:bg-lime-tint"
                  }`}
                >
                  {rad} كم
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-outline-variant bg-canvas-alabaster flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              resetLocationToAllEgypt();
              setLocationModalOpen(false);
            }}
            className="text-micro-caption text-on-surface-variant hover:text-on-surface underline cursor-pointer"
          >
            عرض كل مصر (إلغاء النطاق)
          </button>
          <button
            type="button"
            onClick={() => {
              updateSmartFilters({ maxDistanceKm: selectedRadius, sortBy: "nearest" });
              setLocationModalOpen(false);
            }}
            className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-body-compact transition-all shadow-sm cursor-pointer"
          >
            تطبيق وحفظ النطاق
          </button>
        </div>
      </div>
    </div>
  );
}
