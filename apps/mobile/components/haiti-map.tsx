import {
  communeShape,
  communeShapes,
  departmentLabels,
  departmentShape,
  departmentShapes,
  frameFor,
  LINE,
  MAP_CREDIT,
  MAP_HEIGHT,
  MAP_WIDTH,
  mapView,
  placeAt,
  placeLabels,
  transformOf,
  type PlaceLabel,
} from "@lakay/db/haiti-map";
import type { Department } from "@lakay/db/communities";
import { useEffect, useMemo, useState } from "react";
import { Pressable, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { G, Path, Text as SvgText } from "react-native-svg";
import { ChevronLeft } from "lucide-react-native";
import { FONT, Text } from "~/components/text";
import { t } from "~/lib/i18n";
import { colors } from "~/lib/theme";

export type HaitiMapProps = {
  /** A commune's fill; none is the plain land colour. */
  colorOf?: (slug: string) => string | undefined;
  /** Lit, and the department it is in is shown first. */
  selected?: string | null;
  /** A commune was tapped, in the department being shown. */
  onSelect?: (slug: string) => void;
  /** Height of the drawing; the width is the screen's. Default: the country's own shape. */
  height?: number;
  /** The department shown first when nothing is selected; it follows when it changes. */
  startIn?: Department | null;
  /** Write names on the map (department names on the whole country, else commune names). */
  names?: boolean;
};

/** Sizes of names, in pixels on screen, largest first. */
const NAME_SIZES = [12, 10.5, 9.5];
const DEPARTMENT_SIZE = 12;

/**
 * Haiti drawn by us: the whole country, then a department, then its communes. Works with no
 * connection. A tap on the country opens a department; a tap on a commune chooses it. Every
 * screen that uses it keeps a list of the same places beside it, for search and for screen
 * readers.
 */
export function HaitiMap({ colorOf, selected = null, onSelect, startIn = null, height, names = true }: HaitiMapProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const chosen = communeShape(selected);
  const [department, setDepartment] = useState<Department | null>(chosen?.department ?? startIn);
  useEffect(() => {
    if (!chosen && startIn) setDepartment(startIn);
    // Only when the department to start in changes (a new ranking), not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startIn]);
  // A selection made elsewhere (the list) brings its department into view.
  useEffect(() => {
    if (chosen) setDepartment(chosen.department);
  }, [chosen]);

  const frame = useMemo(() => frameFor(size.width, size.height), [size]);
  const dep = departmentShape(department);
  const view = useMemo(
    // A small chosen commune is brought close; it would be a speck in its department.
    () => mapView(dep, chosen?.department === dep?.name ? chosen : null, frame),
    [dep, chosen, frame],
  );
  const unit = size.width ? size.width / frame.width : 1;
  const labels: PlaceLabel[] = useMemo(() => {
    if (!names || !size.width) return [];
    if (!dep) return departmentLabels(view, DEPARTMENT_SIZE / unit);
    return placeLabels(
      dep.communes,
      view,
      NAME_SIZES.map((px) => px / unit),
      // Leave the "Tout Ayiti" button free.
      { frame, avoid: [{ left: 0, top: 0, right: 110 / unit, bottom: 44 / unit }] },
    );
  }, [names, size.width, dep, view, unit, frame]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    if (width !== size.width || h !== size.height) setSize({ width, height: h });
  };

  const onPress = (e: GestureResponderEvent) => {
    if (!size.width) return;
    const x = e.nativeEvent.locationX / unit;
    const y = e.nativeEvent.locationY / unit;
    const hit = placeAt(communeShapes, view, x, y, 14 / unit);
    if (!hit) return;
    if (!dep || hit.department !== dep.name) setDepartment(hit.department);
    else onSelect?.(hit.id);
  };

  const stroke = 1 / unit / view.scale;
  const landHeight = height;

  return (
    <View>
      <View
        onLayout={onLayout}
        style={{
          width: "100%",
          height: landHeight,
          aspectRatio: landHeight ? undefined : MAP_WIDTH / MAP_HEIGHT,
          backgroundColor: colors.cyanSoft,
          borderRadius: 20,
          overflow: "hidden",
        }}
      >
        <Pressable
          onPress={onPress}
          style={{ flex: 1 }}
          accessibilityRole="image"
          accessibilityLabel={t("haitiMap.label")}
        >
          {size.width ? (
            <Svg width={size.width} height={size.height} viewBox={`0 0 ${frame.width} ${frame.height}`}>
              <G transform={transformOf(view)}>
                {communeShapes.map((s) => (
                  <Path
                    key={s.id}
                    d={s.d}
                    fill={colorOf?.(s.id) ?? colors.card}
                    fillOpacity={dep && s.department !== dep.name ? 0.45 : 1}
                    stroke={colors.borderDark}
                    strokeWidth={stroke * 0.8}
                    strokeLinejoin="round"
                  />
                ))}
                {departmentShapes.map((d) => (
                  <Path
                    key={d.name}
                    d={d.border}
                    fill="none"
                    stroke={colors.ink}
                    strokeOpacity={0.45}
                    strokeWidth={stroke * 1.3}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
                {chosen ? (
                  <Path d={chosen.d} fill="none" stroke={colors.ink} strokeWidth={stroke * 2.5} strokeLinejoin="round" />
                ) : null}
              </G>
              {labels.map((l) =>
                l.lines.map((line, i) =>
                  // A white copy under the name keeps it readable on any fill (no paint-order here).
                  (["halo", "name"] as const).map((layer) => (
                    <SvgText
                      key={`${l.shape.id}-${i}-${layer}`}
                      x={l.x}
                      y={l.y + i * l.size * LINE + l.size * 0.35}
                      fontSize={l.size}
                      fontFamily={l.shape.id === selected ? FONT.extrabold : FONT.semibold}
                      fill={colors.ink}
                      stroke={layer === "halo" ? colors.card : undefined}
                      strokeWidth={layer === "halo" ? l.size * 0.28 : undefined}
                      strokeOpacity={0.85}
                      strokeLinejoin="round"
                      textAnchor="middle"
                    >
                      {line}
                    </SvgText>
                  )),
                ),
              )}
            </Svg>
          ) : null}
        </Pressable>
        {dep ? (
          <Pressable
            onPress={() => setDepartment(null)}
            accessibilityRole="button"
            className="absolute left-3 top-3 flex-row items-center gap-1 rounded-full bg-card px-3 py-2 active:opacity-70"
          >
            <ChevronLeft size={14} color={colors.ink} strokeWidth={2.5} />
            <Text className="text-xs font-bold text-ink">{t("haitiMap.whole")}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text className="mt-1.5 text-[10px] text-faint">{MAP_CREDIT}</Text>
    </View>
  );
}
