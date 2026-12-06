import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { authClient } from "~/lib/auth";
import { Loading } from "./ui";
export function HouseholdGate({ children, returnTo = '/households' }: { children: (accountId: string) => ReactNode; returnTo?: string }) {
  const session = authClient.useSession();
  if (session.isPending) return <Loading />;
  if (!session.data) return <Redirect href={{ pathname: '/sign-in', params: { returnTo } }} />;
  return children(session.data.user.id);
}
