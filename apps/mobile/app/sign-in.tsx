import { router, useLocalSearchParams } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji } from "~/components/emoji";
import { FloatingEmoji } from "~/components/floating-emoji";
import { LogoMark } from "~/components/logo";
import { FONT, Text } from "~/components/text";
import { Body, Button, Headline, Notice } from "~/components/ui";
import { authClient, normalizeHaitiPhone } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { cleanupReturnPath } from "~/lib/reminder-plan";
import { trpc } from "~/lib/trpc";
import { colors } from "~/lib/theme";

/** Welcome and sign-in in one: no carousel to swipe through before doing anything. */
export default function SignIn() {
  const { t, errorText } = useI18n();
  const { returnTo: destination } = useLocalSearchParams<{ returnTo?: string }>();
  const returnTo = cleanupReturnPath(destination);
  const utils = trpc.useUtils();
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const normalized = normalizeHaitiPhone(phoneInput);
    if (!normalized) return setError(t("signIn.invalidPhone"));
    setBusy(true);
    setError(null);
    try {
      const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: normalized });
      if (error) return setError(t("errors.generic"));
      setPhone(normalized);
    } catch (e) {
      // Network failure or timeout: the API isn't reachable.
      setError(e instanceof Error && e.name === "AbortError" ? t("connection.title") : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code) {
    if (!phone || value.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      const { error } = await authClient.phoneNumber.verify({ phoneNumber: phone, code: value.trim() });
      if (error) return setError(t("signIn.invalidCode"));
      await utils.cleanups.invalidate();
      router.replace(returnTo ?? "/");
    } catch (e) {
      setError(e instanceof Error && e.name === "AbortError" ? t("connection.title") : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-6 px-5 pb-6 pt-3" showsVerticalScrollIndicator={false}>
          {/* Brand + proof */}
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <LogoMark size={34} />
              <Text className="font-display text-[24px] text-ink">Lakay</Text>
            </View>
            <Pressable
              onPress={() => router.push("/gallery")}
              accessibilityRole="button"
              className="h-11 flex-row items-center gap-1.5 rounded-full bg-card pl-2.5 pr-3 active:opacity-70"
            >
              <Emoji name="framedPicture" size={22} />
              <Text className="text-[14px] font-bold text-ink">{t("gallery.open")}</Text>
              <ChevronRight color={colors.ink} size={16} strokeWidth={2.5} />
            </Pressable>
          </View>

          {/* Hero: the app's world floating over colour shapes */}
          <View className="h-[260px] overflow-hidden rounded-[32px] bg-lime">
            <View style={[blob, { width: 170, height: 170, right: -40, top: -50, backgroundColor: colors.purple }]} />
            <View style={[blob, { width: 140, height: 140, left: -50, bottom: -40, backgroundColor: colors.orange }]} />
            <View style={[blob, { width: 70, height: 70, right: 70, bottom: 26, backgroundColor: colors.pink }]} />
            <View style={[blob, { width: 46, height: 46, left: 90, top: 30, backgroundColor: colors.cyan }]} />
            <FloatingEmoji />
          </View>

          <Headline lead={t("welcome.lead")} accent={t("welcome.accent")} />

          {/* Sign in */}
          <View className="gap-4 rounded-[28px] bg-card p-5">
            <View className="gap-1">
              <Text className="text-[20px] font-bold text-ink">{t("signIn.title")}</Text>
              <Body muted>{phone ? t("signIn.codeSent", { phone }) : t("signIn.subtitle")}</Body>
            </View>

            {error ? <Notice tone="red">{error}</Notice> : null}

            {phone ? (
              <>
                <TextInput
                  value={code}
                  onChangeText={(v) => {
                    const digits = v.replace(/\D/g, "").slice(0, 6);
                    setCode(digits);
                    if (digits.length === 6) void verify(digits);
                  }}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={6}
                  autoFocus
                  placeholder="••••••"
                  placeholderTextColor={colors.faint}
                  accessibilityLabel={t("signIn.codeLabel")}
                  className="h-16 rounded-2xl bg-background text-center text-[28px] text-ink"
                  style={{ fontFamily: FONT.display, letterSpacing: 12 }}
                />
                <Button label={t("signIn.verify")} onPress={() => verify()} loading={busy} disabled={code.length < 6} />
                <Button
                  label={t("signIn.changeNumber")}
                  variant="ghost"
                  onPress={() => {
                    setPhone(null);
                    setCode("");
                    setError(null);
                  }}
                />
              </>
            ) : (
              <>
                <View className="h-14 flex-row items-center rounded-2xl bg-background">
                  <View className="h-full justify-center px-4">
                    <Text className="text-[16px] font-bold text-ink">🇭🇹 +509</Text>
                  </View>
                  <View className="h-6 w-px bg-border-dark" />
                  <TextInput
                    value={phoneInput}
                    onChangeText={setPhoneInput}
                    placeholder={t("signIn.phonePlaceholder")}
                    placeholderTextColor={colors.faint}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    accessibilityLabel={t("signIn.phoneLabel")}
                    className="h-full flex-1 px-4 text-[17px] text-ink"
                    style={{ fontFamily: FONT.bold }}
                  />
                </View>
                <Button label={t("signIn.sendCode")} onPress={sendCode} loading={busy} />
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const blob = { position: "absolute" as const, borderRadius: 999 };
