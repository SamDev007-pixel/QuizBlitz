import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AWS REC QuizBlitz - Real-time Quiz Platform",
  description: "Experience the fastest real-time quiz engine with premium analytics and a stunning dark UI.",
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <div className="bg-mesh" />
        <div className="bg-grid" />
        <div className="relative z-10 flex-1 flex flex-col">
          {children}
        </div>
      </body>
    </html>
  );
}
