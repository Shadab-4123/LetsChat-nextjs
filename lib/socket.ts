"use client";

import { io, Socket } from "socket.io-client";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@/types/socket";

// Types are reversed on the client:
// Client LISTENS to ServerToClientEvents (first param)
// Client EMITS ClientToServerEvents (second param)
const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  autoConnect: false, // don't connect until user is logged in
});

export default socket;
