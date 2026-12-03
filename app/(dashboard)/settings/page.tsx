"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTheme } from "next-themes";
import { CalendarCheck, KeyRound } from "lucide-react";
import { useLocale } from "@/lib/i18n";
import { useProfile } from "@/lib/hooks/useProfile";
import { sendJson } from "@/lib/http";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function SettingsPage() {
  const { t, locale, setLocale } = useLocale();
  const { profile, mutate } = useProfile();
  const { theme, setTheme } = useTheme();
  const ar = locale === "ar";

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  // The Google OAuth callback redirects back here with ?google=<result>.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("google");
    if (!result) return;
    const messages: Record<string, [boolean, string, string]> = {
      connected: [true, "تم ربط Google بنجاح", "Google connected"],
      not_configured: [false, "لم يتم إعداد GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET بعد", "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured yet"],
      no_refresh_token: [false, "لم تُرجع Google رمز التحديث، أعد المحاولة", "Google did not return a refresh token, try again"],
    };
    const [success, arMsg, enMsg] = messages[result] ?? [false, "فشل ربط Google", "Failed to connect Google"];
    (success ? toast.success : toast.error)(ar ? arMsg : enMsg);
    if (success) mutate();
    window.history.replaceState(null, "", "/settings");
  }, [ar, mutate]);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await sendJson("/api/auth/password", "POST", { currentPassword, newPassword });
      toast.success(ar ? "تم تغيير كلمة المرور" : "Password changed");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-bold">{t.nav.settings}</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{ar ? "الملف الشخصي" : "Profile"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{ar ? "الاسم" : "Name"}</Label>
            <Input value={profile?.full_name ?? ""} disabled readOnly />
          </div>
          <div className="space-y-1.5">
            <Label>{t.client.email}</Label>
            <Input value={profile?.email ?? ""} disabled readOnly />
          </div>
          <div className="space-y-1.5">
            <Label>{ar ? "الدور" : "Role"}</Label>
            <Input value={profile?.role ?? ""} disabled readOnly />
          </div>
          <div className="space-y-1.5">
            <Label>{ar ? "القسم" : "Department"}</Label>
            <Input value={profile?.department ?? "-"} disabled readOnly />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4" />
            {ar ? "ربط Google (التقويم والبريد)" : "Google (Calendar & Gmail)"}
            {profile?.google_connected && <Badge variant="success">{ar ? "متصل" : "Connected"}</Badge>}
          </CardTitle>
          <CardDescription>
            {ar
              ? "يزامن الاجتماعات مع تقويم Google ويرسل ملخص الصباح عبر Gmail."
              : "Syncs meetings to Google Calendar and sends the morning briefing via Gmail."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <a href="/api/google/connect">
              {profile?.google_connected ? (ar ? "إعادة الربط" : "Reconnect") : ar ? "ربط حساب Google" : "Connect Google account"}
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" />
            {ar ? "تغيير كلمة المرور" : "Change password"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="current">{ar ? "كلمة المرور الحالية" : "Current password"}</Label>
              <Input id="current" type="password" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new">{ar ? "كلمة المرور الجديدة (8 أحرف على الأقل)" : "New password (min 8 characters)"}</Label>
              <Input id="new" type="password" required minLength={8} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={saving}>
                {t.common.save}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{ar ? "المظهر واللغة" : "Appearance & Language"}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>
            {ar ? "English" : "العربية"}
          </Button>
          <Button variant="outline" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? (ar ? "الوضع الفاتح" : "Light mode") : ar ? "الوضع الداكن" : "Dark mode"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
