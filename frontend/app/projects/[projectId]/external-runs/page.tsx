"use client";

import React, { Suspense, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

function LegacyExternalRunsRedirect() {
  const params = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const projectId = typeof params?.projectId === "string" ? params.projectId : "";
    if (!projectId) return;
    const runId = searchParams.get("runId");
    router.replace(
      runId ? `/projects/${projectId}/runs/${runId}` : `/projects/${projectId}/runs`
    );
  }, [params, searchParams, router]);

  return (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-500">
      <Loader2 className="w-4 h-4 animate-spin" />
      <span>Redirecting to Test Runs...</span>
    </div>
  );
}

export default function ExternalRunsRedirectPage() {
  return (
    <Suspense fallback={null}>
      <LegacyExternalRunsRedirect />
    </Suspense>
  );
}
