import Link from "next/link";
import { GenerationRunner } from "@/components/generation-runner";
import { Nav } from "@/components/nav";
import "./globals.css";

export const metadata = {
  title: "StudySense",
  description: "Study smarter with confidence-based quizzes and adaptive study content.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand">
              StudySense
            </Link>
            <Nav />
          </div>
        </header>
        <main className="container">{children}</main>
        <GenerationRunner />
      </body>
    </html>
  );
}
