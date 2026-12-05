import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
import { Button, Header, Loading, Notice, Screen } from "./ui";

export function AdminGate({ children }: { children: ReactNode }) {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const me = trpc.me.get.useQuery(undefined, { enabled: Boolean(session.data) });
  if (session.isPending) return <Loading />;
  if (!session.data) return <Redirect href="/sign-in" />;
  if (me.isPending) return <Loading />;
  if (me.error) return <Screen><Header /><Notice tone="red">{errorText(me.error)}</Notice><Button label={t("common.retry")} onPress={() => { void me.refetch(); }} /></Screen>;
  if (me.data.role !== "admin") return <Screen><Header /><Notice tone="red">{t("admin.denied")}</Notice></Screen>;
  return children;
}
