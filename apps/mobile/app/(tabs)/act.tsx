import { Redirect } from "expo-router";

/** Never shown: the tab's button opens the /action sheet instead. */
export default function Act() {
  return <Redirect href="/action" />;
}
