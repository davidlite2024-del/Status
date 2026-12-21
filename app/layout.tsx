import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DLSDEV Status — Состояние сервисов",
  description: "Мониторинг доступности сервисов DLSDEV в реальном времени.",
  metadataBase: new URL("https://status.dlsdev.site"),
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
