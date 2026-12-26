import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
export const googleReady = !!GOOGLE_CLIENT_ID && !!GOOGLE_CLIENT_SECRET;

/** Google sign-in; the first sign-in is the sign-up. There is no database: the session lives in a signed, encrypted cookie. */
export const authOptions: NextAuthOptions = {
  providers: googleReady
    ? [
        GoogleProvider({
          clientId: GOOGLE_CLIENT_ID!,
          clientSecret: GOOGLE_CLIENT_SECRET!,
          authorization: { params: { prompt: "select_account" } },
        }),
      ]
    : [],
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    session({ session, token }) {
      if (session.user) session.user.id = token.sub!;
      return session;
    },
  },
};
