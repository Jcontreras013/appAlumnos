import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ErrorReporter } from "@/components/error-reporter";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { LocaleProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // El idioma elegido en este dispositivo (el panel lo ajusta según el cargo).
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-dvh">
        <ErrorReporter />
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
