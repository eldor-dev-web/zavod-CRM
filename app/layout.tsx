import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import BazaSinxron from "@/components/BazaSinxron";
import UiQatlami from "@/components/ui/UiQatlami";
import { REJIM_SKRIPTI } from "@/lib/rejim";

// Inter: lotin (o', g'), kengaytirilgan lotin va kirill harflari; jadvaldagi raqamlar tekis turadi
const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Zavod CRM",
  description: "To'quv sexi boshqaruv tizimi",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-mode (yorug'/qorong'u) sahifa chizilishidan oldin skript bilan qo'yiladi — shuning uchun suppressHydrationWarning
    <html lang="uz" className={inter.variable} data-mode="light" suppressHydrationWarning>
      <head>
        {/* Tanlangan rejim darhol qo'llanadi (oq "chaqnash" bo'lmasin) */}
        <script dangerouslySetInnerHTML={{ __html: REJIM_SKRIPTI }} />
      </head>
      <body className="flex h-screen bg-fon text-matn font-sans">
        {/* PostgreSQL baza bilan avtomatik sinxronizatsiya */}
        <BazaSinxron />
        {/* Tasdiqlash oynalari va xabarlar (toast) — butun ilova uchun bitta */}
        <UiQatlami />

        {/* Chap tomonda menyu */}
        <Sidebar />
        
        {/* O'ng tomonda asosiy oyna */}
        <main className="flex-1 min-w-0 overflow-y-auto bg-fon">
          <div className="mx-auto w-full max-w-[1600px] px-4 pt-16 pb-8 md:px-8 md:pt-8">{children}</div>
        </main>
      </body>
    </html>
  );
}