That's already handled by the socket events — the DB read is only for the initial load. After that, the socket takes over.

  Here's the full timeline:

  You log in at 10:00 AM
    → GET /api/users → reads from DB → you see everyone's status (snapshot)
    → socket.connect() → you start listening for events

  Alice logs in at 10:05 AM
    → Her socket connects to server
    → Server runs: io.emit("user:online", aliceId)  ← broadcast to ALL connected sockets
    → YOUR client receives "user:online" event
    → This code runs in your ChatPage:

        socket.on("user:online", (userId) => {
          setUsers((prev) =>
            prev.map((u) => (u.id === userId ? { ...u, isOnline: true } : u))
          );
        });

    → Alice's entry in your local state updates to isOnline: true
    → React re-renders → green dot appears next to Alice

  Alice closes tab at 10:30 AM
    → Server fires "user:offline" event
    → Your client updates Alice to isOnline: false
    → Green dot disappears

  So it's a two-layer system:
  ┌───────────────────┬───────────────────┬─────────────────────────────────────────────────────────┐
  │       When        │      Source       │                           How                           │
  ├───────────────────┼───────────────────┼─────────────────────────────────────────────────────────┤
  │ Initial page load │ Database (Prisma) │ GET /api/users returns isOnline field                   │
  ├───────────────────┼───────────────────┼─────────────────────────────────────────────────────────┤
  │ After page load   │ Socket events     │ user:online / user:offline update React state in-memory │
  └───────────────────┴───────────────────┴─────────────────────────────────────────────────────────┘
  The DB gives you the snapshot, the socket gives you the live updates. Both are needed.

  But — as we discussed, neither layer is actually working yet because:
  1. DB isOnline is never set to true (initial load always shows everyone offline)
  2. Socket auth isn't wired up (server rejects the connection, so no events fire)
