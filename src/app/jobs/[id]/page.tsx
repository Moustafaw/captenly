import type { Metadata } from "next";
import { JobDetailClient } from "@/components/jobs/JobDetailClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تفاصيل الوظيفة — سوق وظائف كابتنلي",
  description: "استعرض متطلبات ومزايا فرصة العمل التدريبية وقدّم بسيرتك الذاتية عبر كابتنلي.",
  path: "/jobs",
});

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <JobDetailClient jobId={id} />;
}
