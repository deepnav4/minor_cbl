import Link from "next/link";
import { getServerSession } from "next-auth";
import { Account } from "@/components/account";
import { GenerationRunner } from "@/components/generation-runner";
import { Nav } from "@/components/nav";
import { authOptions } from "@/lib/auth";
import "./globals.css";

export const metadata = {
  title: "StudySense",
  description: "Study smarter with confidence-based quizzes and adaptive study content.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = (await getServerSession(authOptions))?.user;
  return (
    <html lang="en" data-user={user?.id}>
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand">
              StudySense
            </Link>
            {user ? (
              <div className="topbar-right">
                <Nav />
                <Account name={user.name ?? user.email ?? ""} />
              </div>
            ) : null}
          </div>
        </header>
        <main className="container">{children}</main>
        {user ? <GenerationRunner /> : null}
      </body>
    </html>
  );
}
