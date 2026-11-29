"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Language } from "@/lib/i18n";
import { LoginPage } from "@/components/LoginPage";

export function LoginRouteClient() {
  const router = useRouter();
  const [lang, setLang] = useState<Language>("ar");

  const handleLanguageChange = (newLang: Language) => {
    setLang(newLang);
    if (typeof document !== "undefined") {
      document.documentElement.dir = newLang === "ar" ? "rtl" : "ltr";
      document.documentElement.lang = newLang;
    }
  };

  return (
    <LoginPage
      lang={lang}
      onLanguageChange={handleLanguageChange}
      onLoginSuccess={() => {
        router.push("/");
        router.refresh();
      }}
    />
  );
}
