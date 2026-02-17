# Login Logic — How It Should Work

## The Big Question: After the user logs in, how does your app "remember" them?

Every time the browser makes a request (load a page, fetch messages, send a message), the server needs to know **who is making the request**. There are 3 main approaches:

---

## Approach 1: Session-Based Auth (Traditional)

### How it works
```
1. User submits email + password
2. Server checks credentials against DB
3. Server creates a "session" (a record stored on the server) with a random ID
4. Server sends back a cookie: sessionId=abc123
5. Browser auto-attaches this cookie to every future request
6. Server reads the cookie, looks up session → knows who the user is
```

### Where the session is stored
```
Server-side: In memory, Redis, or database

Browser cookie: Only stores the session ID (not user data)
    ┌──────────────────────┐
    │ sessionId = "abc123" │  ← this is all the browser holds
    └──────────────────────┘
                │
                ▼
    Server looks up "abc123" in its session store:
    ┌──────────────────────────────────────┐
    │ abc123 → { userId: "xyz", name: "Satyam", role: "user" } │
    └──────────────────────────────────────┘
```

### Pros
- Simple to understand
- Server has full control — can revoke a session instantly (just delete it)
- Cookie is just an ID, no sensitive data exposed

### Cons
- Server must store every active session (memory/DB)
- Doesn't scale well with multiple servers (need shared session store like Redis)
- Not great for mobile apps (cookies are a browser thing)

---

## Approach 2: JWT (JSON Web Token) — Stateless Auth

### How it works
```
1. User submits email + password
2. Server checks credentials against DB
3. Server creates a JWT: a signed token containing user info
4. Server sends the JWT back (in cookie or response body)
5. Browser stores it (cookie or localStorage) and sends it with every request
6. Server verifies the JWT signature → trusts the data inside without any DB lookup
```

### What a JWT looks like
```
eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ4eXoiLCJuYW1lIjoiU2F0eWFtIn0.abc123signature

It's 3 parts separated by dots:
┌─────────────┐  ┌──────────────────────────┐  ┌─────────────────┐
│   HEADER     │  │       PAYLOAD             │  │   SIGNATURE     │
│ { alg, typ } │  │ { userId, name, exp }     │  │ HMAC(header +   │
│              │  │ (your data, readable)     │  │  payload, SECRET)│
└─────────────┘  └──────────────────────────┘  └─────────────────┘

Anyone can READ the payload (it's just base64, not encrypted).
But nobody can MODIFY it — the signature would break.
```

### Where the JWT is stored
```
Option A: HttpOnly Cookie (RECOMMENDED)
  - Browser auto-sends it with every request
  - JavaScript can't access it (safe from XSS attacks)
  - Server sets it via Set-Cookie header

Option B: localStorage
  - You manually attach it to every fetch() as Authorization header
  - Vulnerable to XSS (any script on your page can steal it)
  - DON'T USE THIS for auth tokens
```

### Pros
- Stateless — server doesn't store anything, just verifies the signature
- Scales perfectly — any server can verify the token independently
- Works for both web and mobile

### Cons
- Can't revoke a JWT before it expires (server has no record of it)
  - Workaround: short expiry (15min) + refresh tokens
- Slightly larger than a session ID cookie
- If your SECRET leaks, all tokens are compromised

---

## Approach 3: NextAuth.js (Auth.js) — Framework-Level Auth

### What it is
A library built specifically for Next.js that handles the entire auth flow for you. It uses JWTs internally (by default) or sessions (with a database adapter).

### How it works
```
1. You configure "providers" (Credentials, Google, GitHub, etc.)
2. NextAuth creates API routes automatically at /api/auth/*
3. User logs in → NextAuth handles verification, token creation, cookies
4. You use useSession() hook to check if user is logged in
5. You use middleware to protect routes
```

### What NextAuth handles for you
```
✓ Login / Logout flow
✓ JWT creation & verification
✓ Secure HttpOnly cookies
✓ Session management
✓ CSRF protection
✓ OAuth providers (Google, GitHub, etc.)
✓ Database adapters (Prisma, MongoDB, etc.)
✓ Middleware for route protection
✓ useSession() hook for client components
✓ getServerSession() for server components
```

### Pros
- Handles 90% of auth logic out of the box
- Battle-tested security (CSRF, XSS, token rotation)
- Easy to add social logins later (Google, GitHub in ~5 lines)
- Built-in Prisma adapter — stores sessions/users in your DB automatically
- Active community, great docs

### Cons
- Learning curve for configuration
- Less flexibility if you want very custom auth flows
- Another dependency

---

## Side-by-Side Comparison

| Feature | Session-Based | JWT (Manual) | NextAuth.js |
|---|---|---|---|
| **Server storage** | Yes (session store) | No (stateless) | Optional (JWT or DB session) |
| **Setup complexity** | Medium | High (lots of gotchas) | Low-Medium (config-based) |
| **Security** | Good | Easy to mess up | Best (handles edge cases) |
| **Revoke access** | Easy (delete session) | Hard (wait for expiry) | Easy (with DB sessions) |
| **Social logins** | Build yourself | Build yourself | 5 lines of config |
| **Protected routes** | Manual middleware | Manual middleware | Built-in middleware |
| **Client-side check** | Custom hook | Custom hook | `useSession()` built-in |
| **Server-side check** | Custom function | Custom function | `getServerSession()` built-in |
| **CSRF protection** | Build yourself | Build yourself | Built-in |
| **Token refresh** | Not needed | Build yourself | Built-in |
| **Scale** | Needs shared store | Scales easily | Scales easily |
| **Mobile-friendly** | No (cookies) | Yes | Yes |
| **Best for** | Simple apps | APIs, mobile backends | **Next.js apps like ours** |

---

## Recommendation: NextAuth.js (Auth.js)

For LetsChat, **NextAuth.js is the clear winner** because:

1. **We're already using Next.js + Prisma** — NextAuth has a Prisma adapter that plugs in directly
2. **Security is handled** — CSRF, XSS protection, secure cookies, token rotation. Doing this manually is where most developers introduce vulnerabilities
3. **Social logins later** — When you want "Sign in with Google", it's 5 lines. With manual JWT, it's 100+ lines
4. **Socket.io integration** — NextAuth sessions can be verified on WebSocket connections too
5. **Less code to maintain** — Auth is critical infrastructure. Bugs here = users locked out or data exposed

---

## The Login Flow with NextAuth.js

```
┌──────────────────────────────────────────────────────────────────────┐
│                        FULL LOGIN FLOW                               │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  BROWSER (login page)                                                │
│  ┌─────────────────────────────────────────┐                        │
│  │ 1. User types email + password           │                        │
│  │ 2. Clicks "Sign In"                      │                        │
│  │ 3. Calls: signIn("credentials", {        │                        │
│  │      email, password                     │                        │
│  │    })                                    │                        │
│  └─────────────────┬───────────────────────┘                        │
│                    │                                                  │
│                    ▼                                                  │
│  NEXTAUTH (server-side, automatic)                                   │
│  ┌─────────────────────────────────────────┐                        │
│  │ 4. Receives email + password             │                        │
│  │ 5. Calls YOUR authorize() function       │                        │
│  │    → You query Prisma for the user       │                        │
│  │    → You compare password with bcrypt    │                        │
│  │    → Return user object or null          │                        │
│  │ 6. If valid: creates JWT + sets cookie   │                        │
│  │ 7. If invalid: returns error             │                        │
│  └─────────────────┬───────────────────────┘                        │
│                    │                                                  │
│                    ▼                                                  │
│  BROWSER (after login)                                               │
│  ┌─────────────────────────────────────────┐                        │
│  │ 8. Cookie is set automatically           │                        │
│  │ 9. Redirect to /chat                     │                        │
│  │ 10. Every page can call useSession()     │                        │
│  │     → Returns { user: { name, email } }  │                        │
│  │ 11. Protected pages check session        │                        │
│  │     → No session? Redirect to /login     │                        │
│  └─────────────────────────────────────────┘                        │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

---

## What the Code Looks Like with NextAuth.js

### 1. Configuration (one-time setup)
```ts
// lib/auth.ts
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },
      // THIS is where YOUR login logic lives
      authorize: async (credentials) => {
        const { email, password } = credentials as {
          email: string;
          password: string;
        };

        // 1. Find user in DB
        const user = await prisma.user.findUnique({
          where: { email },
        });
        if (!user) return null; // user not found

        // 2. Compare password
        const passwordMatch = await bcrypt.compare(password, user.password);
        if (!passwordMatch) return null; // wrong password

        // 3. Return user (NextAuth creates the JWT from this)
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
});
```

### 2. Login Page (what changes)
```ts
// app/login/page.tsx
import { signIn } from "next-auth/react";

function onSubmit(data: FormData) {
  // Instead of console.log, just call signIn:
  signIn("credentials", {
    email: data.email,
    password: data.password,
    redirectTo: "/chat",
  });
}
```

### 3. Protecting a Page
```ts
// app/chat/page.tsx
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function ChatPage() {
  const session = await auth();

  if (!session) redirect("/login"); // not logged in? go to login

  return <div>Welcome, {session.user.name}!</div>;
}
```

### 4. Client-Side Session Check
```ts
// Any client component
import { useSession } from "next-auth/react";

function ChatHeader() {
  const { data: session } = useSession();

  return <p>Logged in as {session?.user?.name}</p>;
}
```

### 5. Logout
```ts
import { signOut } from "next-auth/react";

<button onClick={() => signOut()}>Logout</button>
```

---

## Registration Flow (what happens at /register)

```
1. User fills name, email, password on /register
2. Frontend sends POST /api/users
3. API route:
   a. Validates fields
   b. Checks if email already exists
   c. Hashes password with bcrypt: await bcrypt.hash(password, 12)
   d. Creates user in DB with hashed password
   e. Returns success
4. Frontend redirects to /login
5. User logs in with their credentials
```

Important: The register page does NOT auto-log the user in. They register, then log in separately. This is simpler and more secure.

---

## Summary: What We Need to Build

| Step | What | Package |
|---|---|---|
| 1 | Install NextAuth + bcrypt | `next-auth@beta bcryptjs` |
| 2 | Configure NextAuth with Credentials provider | `lib/auth.ts` |
| 3 | Create auth API route | `app/api/auth/[...nextauth]/route.ts` |
| 4 | Update register to hash passwords | `app/api/users/route.ts` |
| 5 | Update login page to call `signIn()` | `app/login/page.tsx` |
| 6 | Add middleware to protect routes | `middleware.ts` |
| 7 | Wrap app with `SessionProvider` | `app/layout.tsx` |
