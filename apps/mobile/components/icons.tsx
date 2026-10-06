import type { ReportCategory } from "@lakay/db/constants";
import { Cylinder, Ellipsis, Leaf, type LucideIcon, Package, Trash2, Wine, CupSoda } from "lucide-react-native";

export const CATEGORY_ICON: Record<ReportCategory, LucideIcon> = {
  general: Trash2,
  plastic: CupSoda,
  cardboard: Package,
  glass: Wine,
  metal: Cylinder,
  organic: Leaf,
  other: Ellipsis,
};
