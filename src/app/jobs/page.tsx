import type { Metadata } from "next";
import { JobsMarketplaceClient } from "@/components/jobs/JobsMarketplaceClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "سوق وظائف السباحة والإنقاذ في مصر",
  description:
    "اكتشف وظائف مدربي السباحة والمنقذين المعتمدين في الأكاديميات والأندية والمدارس المصرية وقدّم بسيرتك الذاتية مباشرة.",
  path: "/jobs",
});

export default function JobsPage() {
  return <JobsMarketplaceClient />;
}
