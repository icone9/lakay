import { router } from "expo-router";
import { useState } from "react";
import { ChevronRight } from "lucide-react-native";
import { Emoji } from "~/components/emoji";
import { FloatingEmoji } from "~/components/floating-emoji";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Wordmark } from "~/components/logo";
import { FONT, Text } from "~/components/text";
import { Body, Button, Notice } from "~/components/ui";
import { authClient, normalizeHaitiPhone } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

/** Welcome and sign-in in one: no carousel to swipe through before doing anything. */
export default function SignIn() {
  const { t } = useI18n();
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
    const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: normalized });
    setBusy(false);
    if (error) return setError(t("errors.generic"));
    setPhone(normalized);
  }

  async function verify(value = code) {
    if (!phone || value.length < 6) return;
    setBusy(true);
    setError(null);
    const { error } = await authClient.phoneNumber.verify({ phoneNumber: phone, code: value.trim() });
    setBusy(false);
    if (error) return setError(t("signIn.invalidCode"));
    router.replace("/");
  }

  return (
    <View className="flex-1 bg-primary">
      <SafeAreaView edges={["top"]} className="flex-1">
        <View className="flex-1 px-6 pb-8 pt-3">
          <Wordmark light />
          <FloatingEmoji />
          <View className="gap-4">
            <Text className="text-[32px] font-black leading-[38px] text-white">{t("welcome.headline")}</Text>
            <Pressable
              onPress={() => router.push("/gallery")}
              accessibilityRole="button"
              className="flex-row items-center gap-2 self-start rounded-2xl border-b-4 border-primary-shadow bg-white/20 px-4 py-2.5 active:opacity-80"
            >
              <Emoji name="framedPicture" size={22} />
              <Text className="text-[15px] font-black text-white">{t("gallery.open")}</Text>
              <ChevronRight color="#fff" size={18} strokeWidth={3} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView edges={["bottom"]} className="rounded-t-3xl bg-background">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-6 pb-4 pt-7">
            <Text className="text-[24px] font-black text-ink">{t("signIn.title")}</Text>
            <Body muted>{phone ? t("signIn.codeSent", { phone }) : t("signIn.subtitle")}</Body>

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
                  className="h-16 rounded-2xl border-2 border-border bg-surface text-center text-[28px] text-ink"
                  style={{ fontFamily: FONT.extrabold, letterSpacing: 12 }}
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
                <View className="h-14 flex-row items-center rounded-2xl border-2 border-border bg-surface">
                  <View className="h-full justify-center border-r-2 border-border px-4">
                    <Text className="text-[17px] font-black text-ink">🇭🇹 +509</Text>
                  </View>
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
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}
