import type { CollectionPlanSnapshot, HouseholdAddressDetails } from "@lakay/db";
import { communeBySlug } from "@lakay/db/places";
import { Pressable, View } from "react-native";
import { Body, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { providerStrings } from "~/lib/provider-strings";
export function AgreedPlan({ plan }: { plan: Omit<CollectionPlanSnapshot, 'version'> }) {
  const { t } = useI18n();
  return <View className="gap-3"><Text className="font-display text-[25px] text-ink">{plan.name}</Text><Body>{plan.description}</Body><Text className="font-display text-[26px] text-ink">{t("providers.monthly", { amount: (plan.priceMinor / 100).toLocaleString('fr-HT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</Text>
    <Body>{plan.weekdays.map(d => providerStrings.day[d]).join(' · ')}</Body><Body>{plan.windowStart}–{plan.windowEnd} · {t("providers.timezone")}</Body><Body>{t("providers.allowance", { n: plan.bagsPerPickup })}</Body><Body>{t("providers.accepted")}: {plan.acceptedWaste}</Body><Body>{t("providers.excluded")}: {plan.excludedWaste}</Body><Body>{t("providers.terms")}: {plan.terms}</Body>
  </View>;
}
export function PrivateAddress({ address }: { address: HouseholdAddressDetails }) {
  const { t } = useI18n();
  return <Section title={t("households.addressSnapshot")}><Text className="text-[18px] font-bold text-ink">{address.label}</Text><Body>{address.street} · {communeBySlug(address.communityId)?.name ?? address.communityId}</Body>{address.landmark ? <Body>{address.landmark}</Body> : null}<Body>{address.contactName} · {address.contactPhone}</Body>{address.instructions ? <Body>{address.instructions}</Body> : null}<Body muted>{address.lat.toFixed(6)}, {address.lng.toFixed(6)}</Body></Section>;
}

export function HouseholdCheck({ label, checked, onChange, disabled, radio = false }: { label: string; checked: boolean; onChange: () => void; disabled?: boolean; radio?: boolean }) {
  return <Pressable accessibilityRole={radio ? "radio" : "checkbox"} accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onChange} className="flex-row items-start gap-3 rounded-2xl bg-card p-4">
    <View className={`h-6 w-6 items-center justify-center rounded-full ${checked ? 'bg-lime' : 'border border-border'}`}><Text className="text-[15px] font-bold text-ink">{checked ? '✓' : ''}</Text></View><Text className="flex-1 text-[15px] leading-[22px] text-ink">{label}</Text>
  </Pressable>;
}
