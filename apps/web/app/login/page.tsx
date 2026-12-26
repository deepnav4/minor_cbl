import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { GoogleButton } from "@/components/account";
import { authOptions, googleReady } from "@/lib/auth";

export const metadata = { title: "Sign in · StudySense" };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await getServerSession(authOptions)) redirect("/");
  const { error, callbackUrl } = await searchParams;
  return (
    <div className="card login">
      <h1>Welcome to StudySense</h1>
      <p>Sign in or create an account with Google. New here? Your account is made the first time you continue.</p>
      {error ? (
        <div className="banner banner-error small" role="alert">
          {error === "AccessDenied" ? "Google sign-in was cancelled." : "Couldn't sign you in. Please try again."}
        </div>
      ) : null}
      {googleReady ? (
        <GoogleButton callbackUrl={typeof callbackUrl === "string" ? callbackUrl : "/"} />
      ) : (
        <div className="banner small">Google sign-in isn&apos;t set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see README).</div>
      )}
    </div>
  );
}
