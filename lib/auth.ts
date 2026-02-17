import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        // 1. Check if credentials were provided
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        // 2. Find user in database by email
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });

        // 3. If no user found, return null (NextAuth shows error)
        if (!user) {
          return null;
        }

        // 4. Compare the plain password with the hashed password in DB
        const passwordMatch = await bcrypt.compare(
          credentials.password,
          user.password
        );

        // 5. If password doesn't match, return null
        if (!passwordMatch) {
          return null;
        }

        // 6. Return user object — NextAuth puts this into the JWT
        return {
          id: user.id,
          name: user.name,
          email: user.email,
        };
      },
    }),
  ],

  // Use JWT strategy (not database sessions)
  session: {
    strategy: "jwt",
  },

  // Custom pages — use our own login page, not NextAuth's default
  pages: {
    signIn: "/login",
  },

  callbacks: {
    // Put user.id into the JWT token
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },

    // Make user.id available in useSession() on the client
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
};
