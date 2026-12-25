"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { qaApi } from "../../lib/api";

export default function LegacyTestCasesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    qaApi
      .listProjects()
      .then(({ projects }) => {
        if (projects[0]?.id) {
          router.replace(`/projects/${projects[0].id}/test-cases`);
        } else {
          router.replace("/");
        }
      })
      .catch(() => router.replace("/"));
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#000000] text-zinc-500 text-xs gap-2">
      <Loader2 className="w-4 h-4 animate-spin" />
      <span>Redirecting to project test cases...</span>
    </div>
  );
}
