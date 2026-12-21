import { GiveOnline } from "~/components/online-payment";
import { Body, Header, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";

/** A donation to Lakay operations (no campaign), through Icone Pay. */
export default function GiveLakay() {
  const { t } = useI18n();
  const signedIn = Boolean(authClient.useSession().data);
  return <Screen>
    <Header />
    <Title>{t("funds.giveLakay")}</Title>
    <Body muted>{t("funds.giveLakayHint")}</Body>
    <GiveOnline campaignId={null} signedIn={signedIn} returnTo="/give" />
  </Screen>;
}
