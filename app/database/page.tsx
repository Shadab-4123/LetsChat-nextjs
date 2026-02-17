"use client";

import { useState } from "react";

type DbTestResult = {
  status: string;
  connection?: string;
  created?: {
    id: string;
    name: string;
    email: string;
    status: string;
    isOnline: boolean;
    lastSeen: string;
    createdAt: string;
    updatedAt: string;
  };
  totalUsers?: number;
  error?: string;
};

export default function DatabaseTestPage() {
  const [result, setResult] = useState<DbTestResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function testConnection() {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/db-test");
      const data = await res.json();
      setResult(data);
    } catch {
      setResult({ status: "error", error: "Failed to reach API" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-black p-8">
      <div className="w-full max-w-lg space-y-6">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Prisma + MongoDB Test
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Creates a User using Prisma, reads it back, and shows the total count.
        </p>

        <button
          onClick={testConnection}
          disabled={loading}
          className="rounded-full bg-zinc-900 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {loading ? "Testing..." : "Create Test User & Verify"}
        </button>

        {result && (
          <div
            className={`rounded-lg border p-4 ${
              result.status === "success"
                ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950"
                : "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950"
            }`}
          >
            <p
              className={`font-semibold ${
                result.status === "success"
                  ? "text-green-800 dark:text-green-300"
                  : "text-red-800 dark:text-red-300"
              }`}
            >
              {result.status === "success" ? "Connected!" : "Error"}
            </p>

            {result.connection && (
              <p className="mt-1 text-sm text-green-700 dark:text-green-400">
                {result.connection}
              </p>
            )}

            {result.created && (
              <div className="mt-3">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  User created and read back from DB:
                </p>
                <pre className="mt-1 overflow-auto rounded bg-zinc-100 p-3 text-xs text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                  {JSON.stringify(result.created, null, 2)}
                </pre>
              </div>
            )}

            {result.totalUsers !== undefined && (
              <p className="mt-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Total users in database: {result.totalUsers}
              </p>
            )}

            {result.error && (
              <p className="mt-1 text-sm text-red-700 dark:text-red-400">
                {result.error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
