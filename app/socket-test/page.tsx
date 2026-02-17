"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import socket from "@/lib/socket";

export default function SocketTestPage() {
  const { data: session } = useSession();
  const [isConnected, setIsConnected] = useState(false);
  const [transport, setTransport] = useState("N/A");
  const [logs, setLogs] = useState<string[]>([]);

  function addLog(msg: string) {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  }

  useEffect(() => {
    if (!session?.user) return;

    // Set auth and connect
    socket.auth = {
      userId: session.user.id,
      userName: session.user.name,
    };
    socket.connect();

    function onConnect() {
      setIsConnected(true);
      setTransport(socket.io.engine.transport.name);
      addLog(`Connected! Socket ID: ${socket.id}`);
      addLog(`Transport: ${socket.io.engine.transport.name}`);

      // Listen for transport upgrade (polling → websocket)
      socket.io.engine.on("upgrade", (t) => {
        setTransport(t.name);
        addLog(`Transport upgraded to: ${t.name}`);
      });
    }

    function onDisconnect(reason: string) {
      setIsConnected(false);
      setTransport("N/A");
      addLog(`Disconnected. Reason: ${reason}`);
    }

    function onUserOnline(userId: string) {
      addLog(`User came online: ${userId}`);
    }

    function onUserOffline(userId: string) {
      addLog(`User went offline: ${userId}`);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("user:online", onUserOnline);
    socket.on("user:offline", onUserOffline);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("user:online", onUserOnline);
      socket.off("user:offline", onUserOffline);
      socket.disconnect();
    };
  }, [session]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-8 dark:bg-black">
      <div className="w-full max-w-lg space-y-6">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Socket.io Connection Test
        </h1>

        {!session ? (
          <div className="rounded-lg border border-yellow-300 bg-yellow-50 p-4 text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-300">
            You must be logged in to test the socket. Go to{" "}
            <a href="/login" className="underline font-medium">/login</a> first.
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div
                className={`h-3 w-3 rounded-full ${
                  isConnected ? "bg-green-500" : "bg-red-500"
                }`}
              />
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                {isConnected ? "Connected" : "Disconnected"}
              </span>
              <span className="text-xs text-zinc-400">
                Transport: {transport}
              </span>
            </div>

            <div className="text-sm text-zinc-600 dark:text-zinc-400">
              Logged in as: <strong>{session.user.name}</strong> ({session.user.email})
            </div>

            <div className="rounded-lg border border-zinc-200 bg-zinc-100 p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Event Log:
              </p>
              <div className="max-h-64 overflow-auto space-y-1">
                {logs.length === 0 ? (
                  <p className="text-xs text-zinc-400">Waiting for events...</p>
                ) : (
                  logs.map((log, i) => (
                    <p key={i} className="text-xs font-mono text-zinc-700 dark:text-zinc-300">
                      {log}
                    </p>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
