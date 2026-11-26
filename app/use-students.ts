"use client";

import { useEffect, useState } from "react";
import type { Student } from "@/lib/visit-types";

export function useStudents() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/students", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { students?: Student[]; error?: string };
        if (!response.ok || !Array.isArray(data.students)) {
          throw new Error(data.error || "学生ブースを読み込めませんでした。");
        }
        setStudents(data.students);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "学生ブースを読み込めませんでした。");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return { students, loading, error };
}
