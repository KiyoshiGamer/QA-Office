import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "QA-Office | AI QA Engineering Workspace",
  description:
    "GitHub-inspired AI QA workspace on the PERN stack with codebase scanning, test cases, Playwright automation, Kanban orchestration, and dynamic AI agents.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('qa-office-theme');
    if (saved !== 'light') {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-zinc-50 dark:bg-[#000000] text-zinc-900 dark:text-zinc-100 selection:bg-blue-500/20 dark:selection:bg-blue-500/30 transition-colors">
        {children}
      </body>
    </html>
  );
}
