import type { Metadata } from "next";
import { HireCoachesClient } from "@/components/jobs/HireCoachesClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تصفح الكباتن للتوظيف — كابتنلي",
  description: "ابحث عن مدربي السباحة والمنقذين المعتمدين ووجّه لهم دعوات توظيف مباشرة.",
  path: "/jobs/coaches",
  noIndex: true,
});

export default function HireCoachesPage() {
  return <HireCoachesClient />;
}
