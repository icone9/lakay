import { DEPARTMENTS } from "@lakay/db/communities";
import { communeAt, communeBySlug, searchCommunes } from "@lakay/db/places";
import { Check, LocateFixed, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { HaitiMap } from "~/components/haiti-map";
import { FONT, Text } from "~/components/text";
import { Divider, Notice, Segmented } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { currentPosition, lastKnownPosition, PermissionError } from "~/lib/location";
import { colors } from "~/lib/theme";

/**
 * Choose a home commune among 140: the phone's position first, then the map of Haiti
 * (a department, then a commune) or a search grouped by department. Works offline, except
 * for finding the position.
 */
export function AreaPicker({ value, onChange }: { value: string | null; onChange: (slug: string) => void }) {
  const { t } = useI18n();
  const [suggestedId, setSuggestedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [view, setView] = useState<"map" | "list">("map");
  const [query, setQuery] = useState("");

  // If the phone already knows where it is, offer that commune up front, without asking.
  useEffect(() => {
    lastKnownPosition()
      .then((pos) => {
        if (pos) setSuggestedId(communeAt(pos).slug);
      })
      .catch(() => undefined);
  }, []);

  async function locate() {
    setLocating(true);
    setLocateError(null);
    try {
      const slug = communeAt(await currentPosition()).slug;
      setSuggestedId(slug);
      onChange(slug);
    } catch (error) {
      setLocateError(t(error instanceof PermissionError ? "areaPicker.locationDenied" : "areaPicker.locationFailed"));
    } finally {
      setLocating(false);
    }
  }

  const groups = useMemo(() => {
    const matches = searchCommunes(query);
    return DEPARTMENTS.map((department) => ({
      department,
      communes: matches.filter((c) => c.department === department),
    })).filter((g) => g.communes.length > 0);
  }, [query]);

  const suggested = communeBySlug(suggestedId);
  const chosen = communeBySlug(value);

  return (
    <View className="gap-3">
      {suggested && suggested.slug !== value ? (
        <Pressable
          onPress={() => onChange(suggested.slug)}
          accessibilityRole="button"
          className="flex-row items-center gap-3 rounded-[24px] bg-lime p-4 active:opacity-80"
        >
          <LocateFixed color={colors.ink} size={20} />
          <Text className="flex-1 text-[15px] font-bold text-ink">{t("onboarding.suggested", { name: suggested.name })}</Text>
          <Text className="text-[14px] font-bold text-ink underline">{t("onboarding.useThis")}</Text>
        </Pressable>
      ) : !suggested ? (
        <Pressable
          onPress={locate}
          disabled={locating}
          accessibilityRole="button"
          className="flex-row items-center gap-3 rounded-[24px] bg-card p-4 active:opacity-80"
        >
          {locating ? <ActivityIndicator color={colors.ink} /> : <LocateFixed color={colors.ink} size={20} />}
          <Text className="flex-1 text-[15px] font-bold text-ink">{t("areaPicker.locate")}</Text>
        </Pressable>
      ) : null}
      {locateError ? <Notice tone="muted">{locateError}</Notice> : null}

      <Segmented
        options={[
          { value: "map", label: t("leaderboard.view.map") },
          { value: "list", label: t("leaderboard.view.list") },
        ]}
        value={view}
        onChange={setView}
      />

      {view === "map" ? (
        <View className="gap-2">
          <HaitiMap selected={value} onSelect={onChange} />
          <Text className="text-[13px] leading-[18px] text-muted">
            {chosen ? t("onboarding.chosen", { name: chosen.name }) : t("areaPicker.mapHint")}
          </Text>
        </View>
      ) : (
        <>
          <View className="h-14 flex-row items-center gap-2 rounded-full bg-card px-4">
            <Search color={colors.faint} size={20} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("onboarding.search")}
              placeholderTextColor={colors.faint}
              autoCorrect={false}
              className="h-full flex-1 text-base text-ink"
              style={{ fontFamily: FONT.medium }}
            />
          </View>

          {groups.length === 0 ? <Notice tone="muted">{t("onboarding.noResults")}</Notice> : null}

          {groups.map((g) => (
            <View key={g.department} className="gap-1.5">
              <Text className="px-1 pt-2 text-[12px] font-bold uppercase tracking-widest text-muted">{g.department}</Text>
              <View className="rounded-[28px] bg-card px-4">
                {g.communes.map((c, i) => {
                  const selected = c.slug === value;
                  return (
                    <View key={c.slug}>
                      {i > 0 ? <Divider /> : null}
                      <Pressable
                        onPress={() => onChange(c.slug)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        className="min-h-14 flex-row items-center gap-3 py-2.5 active:opacity-70"
                      >
                        <View className="flex-1">
                          <Text className={`text-[16px] font-bold ${selected ? "text-lime-deep" : "text-ink"}`}>{c.name}</Text>
                          {c.name !== c.official ? <Text className="text-[12px] text-muted">{c.official}</Text> : null}
                        </View>
                        {selected ? (
                          <View className="h-7 w-7 items-center justify-center rounded-full bg-ink">
                            <Check color={colors.lime} size={14} strokeWidth={3} />
                          </View>
                        ) : null}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </>
      )}
    </View>
  );
}
