import { Image } from "expo-image";

/**
 * 3D icons: Microsoft Fluent Emoji (MIT licence, github.com/microsoft/fluentui-emoji),
 * bundled as PNGs so they look identical on every phone instead of each OS's emoji font.
 */
const SOURCES = {
  medalGold: require("../assets/emoji/1st-place-medal.png"),
  medalSilver: require("../assets/emoji/2nd-place-medal.png"),
  medalBronze: require("../assets/emoji/3rd-place-medal.png"),
  broom: require("../assets/emoji/broom.png"),
  bustInSilhouette: require("../assets/emoji/bust-in-silhouette.png"),
  calendar: require("../assets/emoji/calendar.png"),
  camera: require("../assets/emoji/camera.png"),
  checkMarkButton: require("../assets/emoji/check-mark-button.png"),
  crown: require("../assets/emoji/crown.png"),
  deliveryTruck: require("../assets/emoji/delivery-truck.png"),
  fire: require("../assets/emoji/fire.png"),
  flexedBiceps: require("../assets/emoji/flexed-biceps.png"),
  framedPicture: require("../assets/emoji/framed-picture.png"),
  gemStone: require("../assets/emoji/gem-stone.png"),
  globeShowingAmericas: require("../assets/emoji/globe-showing-americas.png"),
  glowingStar: require("../assets/emoji/glowing-star.png"),
  heartWithRibbon: require("../assets/emoji/heart-with-ribbon.png"),
  hourglassNotDone: require("../assets/emoji/hourglass-not-done.png"),
  house: require("../assets/emoji/house.png"),
  locked: require("../assets/emoji/locked.png"),
  megaphone: require("../assets/emoji/megaphone.png"),
  package: require("../assets/emoji/package.png"),
  partyPopper: require("../assets/emoji/party-popper.png"),
  peopleHugging: require("../assets/emoji/people-hugging.png"),
  raisingHands: require("../assets/emoji/raising-hands.png"),
  recyclingSymbol: require("../assets/emoji/recycling-symbol.png"),
  rocket: require("../assets/emoji/rocket.png"),
  roundPushpin: require("../assets/emoji/round-pushpin.png"),
  seedling: require("../assets/emoji/seedling.png"),
  shoppingBags: require("../assets/emoji/shopping-bags.png"),
  sparkles: require("../assets/emoji/sparkles.png"),
  star: require("../assets/emoji/star.png"),
  trophy: require("../assets/emoji/trophy.png"),
  wastebasket: require("../assets/emoji/wastebasket.png"),
  wavingHand: require("../assets/emoji/waving-hand.png"),
  worldMap: require("../assets/emoji/world-map.png"),
} as const;

export type EmojiName = keyof typeof SOURCES;

export function Emoji({ name, size = 28 }: { name: EmojiName; size?: number }) {
  return <Image source={SOURCES[name]} style={{ width: size, height: size }} contentFit="contain" />;
}
