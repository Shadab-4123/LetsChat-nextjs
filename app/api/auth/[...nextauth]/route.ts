import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);

// NextAuth needs both GET and POST handlers
// GET  → handles session checks, CSRF token, provider pages
// POST → handles sign in, sign out, callback
export { handler as GET, handler as POST };
