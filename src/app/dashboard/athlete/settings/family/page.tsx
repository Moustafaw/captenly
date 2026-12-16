import type { Metadata } from "next";
import AthleteFamilySettingsClient from "./AthleteFamilySettingsClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({ title: "إدارة ملفات الأبناء والأسرة", description: "إدارة حسابات الأبناء ومتابعة حصصهم وسجلاتهم الرياضية.", path: "/dashboard/athlete/settings/family", noIndex: true });

export default function Page() {
  return <AthleteFamilySettingsClient />;
}
