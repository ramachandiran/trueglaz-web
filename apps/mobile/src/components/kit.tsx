/**
 * The app's visual kit (the 2026 redesign): big left-aligned page titles, round
 * icon buttons, pill chips, pill buttons, product cards with a floating action,
 * list rows and section heads. Screens compose these instead of styling inline,
 * so every screen has the same rhythm. Colours come from the theme only, so
 * dark (the default) and light both follow.
 */
import { Image, Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { gradeOf, gradeText, money, PHOTO_BG, useGrades, type Theme } from '@trueglaz/core'
import { TIGHT_FONT_SCALE, Txt } from './Txt'
import { useTheme } from '../theme/ThemeContext'

type IconName = React.ComponentProps<typeof Ionicons>['name']

/** The soft drop shadow cards and round buttons sit on. */
export function lift(t: Theme, strong = false): ViewStyle {
  const dark = t.name === 'dark'
  return {
    shadowColor: '#000',
    shadowOpacity: dark ? (strong ? 0.45 : 0.32) : (strong ? 0.16 : 0.1),
    shadowRadius: strong ? 18 : 14,
    shadowOffset: { width: 0, height: strong ? 10 : 6 },
    elevation: strong ? 8 : 4,
  }
}

/**
 * The big headline every tab screen opens with, and an optional row of round
 * actions above it. It sits fixed above the screen's scroll. Pass `scrolled`
 * (true once the content has moved under it) for the divider and soft shadow,
 * the same as Home's greeting bar; at rest there is no line.
 */
export function PageTitle({ title, sub, actions, back, scrolled }: {
  title: string; sub?: string; actions?: React.ReactNode; back?: () => void; scrolled?: boolean
}) {
  const t = useTheme()
  return (
    <View style={[{ paddingHorizontal: t.space.x4, paddingBottom: t.space.x3, backgroundColor: t.colors.bg, zIndex: 2,
      borderBottomWidth: 1, borderBottomColor: scrolled ? t.colors.border : 'transparent' },
      scrolled ? { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 } : null]}>
      {(back || actions) ? (
        <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {back ? <RoundIcon icon="chevron-back" label="Back" onPress={back} /> : <View />}
          <View style={{ flexDirection: 'row', gap: t.space.x2 }}>{actions}</View>
        </View>
      ) : <View style={{ height: 8 }} />}
      <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: 34, fontWeight: t.weight.bold as never, letterSpacing: -0.8, marginTop: 6 }}>
        {title}
      </Txt>
      {sub && <Txt style={{ color: t.colors.textMuted, fontSize: t.size.md, marginTop: 4 }}>{sub}</Txt>}
    </View>
  )
}

export function RoundIcon({ icon, label, onPress, size = 40, tone = 'raised' }: {
  icon: IconName; label: string; onPress?: () => void; size?: number; tone?: 'raised' | 'cta' | 'glass'
}) {
  const t = useTheme()
  const bg = tone === 'cta' ? t.colors.cta : tone === 'glass' ? 'rgba(16,28,36,0.55)' : t.colors.bgRaised
  const fg = tone === 'cta' ? t.colors.onCta : tone === 'glass' ? '#f3f1e4' : t.colors.text
  return (
    // Without an action it is only a picture of a button (inside a tile that is
    // the button), so it is a plain view: nothing to focus, nothing to announce.
    onPress ? (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
        style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, tone !== 'glass' && lift(t)]}>
        <Ionicons name={icon} size={Math.round(size * 0.48)} color={fg} />
      </Pressable>
    ) : (
      <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, tone !== 'glass' && lift(t)]}>
        <Ionicons name={icon} size={Math.round(size * 0.48)} color={fg} />
      </View>
    )
  )
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  const t = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
      style={[{ minHeight: 34, paddingVertical: 6, paddingHorizontal: 16, borderRadius: t.radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: on ? t.colors.cta : t.colors.bgRaised }, !on && lift(t)]}>
      {icon && <Ionicons name={icon} size={14} color={on ? t.colors.onCta : t.colors.text} />}
      <Txt style={{ fontSize: t.size.sm, color: on ? t.colors.onCta : t.colors.text, fontWeight: (on ? t.weight.bold : t.weight.medium) as never }}>{label}</Txt>
    </Pressable>
  )
}

/** A horizontal row of chips that scrolls past the screen edge. */
export function ChipRow({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: t.space.x4, gap: t.space.x2, paddingVertical: 6 }}>
      {children}
    </ScrollView>
  )
}

/**
 * The pill button. `primary` is the orange action (navy text, soft orange
 * glow), `ghost` the cream / dark one with the orange outline. `block` fills
 * the width, as at the foot of a product page.
 */
export function Pill({ label, onPress, variant = 'primary', block, small, disabled, icon }: {
  label: string; onPress?: () => void; variant?: 'primary' | 'ghost'; block?: boolean; small?: boolean; disabled?: boolean; icon?: IconName
}) {
  const t = useTheme()
  const primary = variant === 'primary'
  // A pill with no action is a label shaped like a button (inside a tile that
  // is the button): a plain view, so it is not a second button to focus.
  const Box = (onPress ? Pressable : View) as typeof Pressable
  return (
    <Box onPress={disabled ? undefined : onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityState={onPress ? { disabled: !!disabled } : undefined}
      style={[{
        // minHeight, not height: with the phone's text at 200% (TG-148) the label wraps and the pill grows.
        minHeight: small ? 38 : 52, paddingVertical: 8, paddingHorizontal: small ? 20 : 26, borderRadius: t.radius.pill,
        alignSelf: block ? 'stretch' : 'flex-start', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        backgroundColor: primary ? t.colors.cta : 'transparent', borderWidth: primary ? 0 : 1.5, borderColor: t.colors.cta,
        opacity: disabled ? 0.5 : 1,
      }, primary && !disabled && { shadowColor: t.colors.cta, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 }]}>
      {icon && <Ionicons name={icon} size={17} color={primary ? t.colors.onCta : t.colors.text} />}
      <Txt style={{
        color: primary ? t.colors.onCta : t.colors.text, fontWeight: t.weight.bold as never,
        fontSize: small ? t.size.sm : t.size.md, letterSpacing: block && primary && !small ? 0.6 : 0,
        textTransform: block && primary && !small ? 'uppercase' : 'none', textAlign: 'center', flexShrink: 1,
      }}>{label}</Txt>
    </Box>
  )
}

/** A titled section with an optional subtitle and "View all". */
export function SectionHead({ title, sub, onAll }: { title: string; sub?: string; onAll?: () => void }) {
  const t = useTheme()
  return (
    <View style={{ paddingHorizontal: t.space.x4, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: t.space.x3 }}>
      <View style={{ flex: 1 }}>
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: 26, fontWeight: t.weight.bold as never, letterSpacing: -0.5 }}>{title}</Txt>
        {sub && <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, marginTop: 2 }}>{sub}</Txt>}
      </View>
      {onAll && (
        <Pressable onPress={onAll} hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }} accessibilityRole="link">
          <Txt style={{ color: t.colors.text, fontSize: t.size.xs, opacity: 0.85 }}>View all</Txt>
        </Pressable>
      )}
    </View>
  )
}

/** The picture of a piece of gear: the photo if there is one, else a drawn tile. */
export function GearArt({ uri, lens, brand, width, height, radius = 12, icon }: {
  uri?: string | null; lens?: boolean; brand?: string | null; width: number | `${number}%`; height: number; radius?: number; icon?: number
}) {
  const t = useTheme()
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: uri ? PHOTO_BG : t.colors.bgSunken, alignItems: 'center', justifyContent: 'center' }}>
      {uri
        ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
        : <Ionicons name={lens ? 'aperture-outline' : 'camera-outline'} size={icon ?? 48} color={t.colors.textMuted} />}
      {!uri && brand && (
        <Txt style={{ position: 'absolute', bottom: 10, fontSize: 9, letterSpacing: 1.6, fontWeight: t.weight.bold as never, color: t.colors.textMuted }}>
          {brand.toUpperCase()}
        </Txt>
      )}
    </View>
  )
}

/** A small pill on a photo: the grade (dark) or the saving (orange). */
export function PhotoBadge({ label, tone = 'dark', right }: { label: string; tone?: 'dark' | 'cta'; right?: boolean }) {
  const t = useTheme()
  return (
    <View style={{ position: 'absolute', top: 8, [right ? 'right' : 'left']: 8, height: 22, paddingHorizontal: 9, borderRadius: t.radius.pill,
      justifyContent: 'center', backgroundColor: tone === 'cta' ? t.colors.cta : t.colors.text }}>
      <Txt maxFontSizeMultiplier={TIGHT_FONT_SCALE} style={{ fontSize: 11, fontWeight: t.weight.bold as never, color: tone === 'cta' ? t.colors.onCta : t.colors.bg }}>{label}</Txt>
    </View>
  )
}

/**
 * Grade badge (TG-223): the letter in a filled circle, then the word, "A+ Like new".
 * Green for A+ and A, navy for B and C, amber for D. Never the TG code.
 */
export function GradeBadge({ code, size = 'md', style }: { code: string | null | undefined; size?: 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  const grades = useGrades()
  const g = gradeOf(code, grades)
  if (!g) return null
  const solid = g.tone === 'top' ? t.colors.good : g.tone === 'low' ? t.colors.warn : t.colors.text
  const soft = g.tone === 'top' ? t.colors.goodSoft : g.tone === 'low' ? t.colors.warnSoft : t.colors.bgSunken
  const fg = g.tone === 'mid' ? t.colors.text : solid
  const font = size === 'lg' ? 15 : size === 'sm' ? 11 : 12
  const circle = size === 'lg' ? 26 : size === 'sm' ? 18 : 20
  return (
    <View accessible accessibilityLabel={`Grade ${gradeText(code, grades)}`}
      style={[{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingLeft: 2, paddingRight: 9, paddingVertical: 2,
        borderRadius: t.radius.pill, backgroundColor: soft }, style]}>
      <View style={{ minWidth: circle + 4, height: circle, paddingHorizontal: 4, borderRadius: circle, backgroundColor: solid, alignItems: 'center', justifyContent: 'center' }}>
        <Txt maxFontSizeMultiplier={TIGHT_FONT_SCALE} style={{ color: t.colors.bgRaised, fontSize: font - 1, fontWeight: t.weight.bold as never }}>{g.letter}</Txt>
      </View>
      {!!g.label && <Txt maxFontSizeMultiplier={TIGHT_FONT_SCALE} style={{ color: fg, fontSize: font, fontWeight: t.weight.bold as never }}>{g.label}</Txt>}
    </View>
  )
}

/** Where a grade sits on the D to A+ scale (TG-223), with what it means. */
export function GradeSummary({ code }: { code: string }) {
  const t = useTheme()
  const grades = useGrades()
  const g = gradeOf(code, grades)
  if (!g) return null
  const scale = [...grades].sort((a, b) => a.rank - b.rank)
  const on = g.tone === 'top' ? t.colors.good : g.tone === 'low' ? t.colors.warn : t.colors.text
  return (
    <View style={{ gap: t.space.x2 }}>
      <GradeBadge code={code} size="lg" />
      <Txt style={{ fontSize: t.size.sm, color: t.colors.textMuted }}>{g.meaning} Checked by a TrueGlaz technician.</Txt>
      <View accessible accessibilityLabel={`Grade ${g.letter} on a scale from ${scale[0]?.letter} to ${scale[scale.length - 1]?.letter}`}
        style={{ flexDirection: 'row', gap: 4 }}>
        {scale.map((x) => (
          <View key={x.code} style={{ flex: 1, paddingVertical: 3, borderRadius: 6, alignItems: 'center', backgroundColor: x.code === g.code ? on : t.colors.bgSunken }}>
            <Txt maxFontSizeMultiplier={TIGHT_FONT_SCALE} style={{ fontSize: 11, fontWeight: t.weight.bold as never, color: x.code === g.code ? t.colors.bgRaised : t.colors.textMuted }}>{x.letter}</Txt>
          </View>
        ))}
      </View>
    </View>
  )
}

/** Choosing a condition (TG-223): one card per grade, letter and word, with what it means. */
export function GradePicker({ value, onChange }: { value: string | null; onChange: (code: string) => void }) {
  const t = useTheme()
  const grades = useGrades()
  return (
    <View accessibilityRole="radiogroup" style={{ gap: t.space.x2 }}>
      {grades.map((g) => {
        const on = value === g.code
        return (
          <Pressable key={g.code} onPress={() => onChange(g.code)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={`${gradeText(g.code, grades)}. ${g.meaning}`}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 12, borderRadius: t.radius.md, backgroundColor: t.colors.bgRaised,
              borderWidth: on ? 2 : 1, borderColor: on ? t.colors.text : t.colors.border }}>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? t.colors.text : t.colors.textMuted} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, gap: 4 }}>
              <GradeBadge code={g.code} />
              <Txt style={{ fontSize: t.size.sm, color: t.colors.textMuted }}>{g.meaning}</Txt>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

export type CardGear = {
  title: string; brandName?: string | null; gradeCode: string; priceMinor: number
  msrpMinor?: number | null; savedPct?: number | null; categorySlug?: string | null
}

const isLens = (g: { title: string; categorySlug?: string | null }) =>
  /lens/i.test(g.categorySlug ?? '') || /\d+mm\b|f\/\d/i.test(g.title)

/**
 * What a screen reader or voice control says for a product card (TG-316): the words that are
 * on the card, in the order they are on the card, so "Canon EOS R5" or "Inspected" both match.
 */
function cardLabel(g: CardGear, name: string): string {
  const parts = [
    gradeText(g.gradeCode),
    g.savedPct != null && g.savedPct > 0 ? `-${g.savedPct}%` : null,
    'Inspected · 25 checks',
    g.brandName ?? null,
    name,
    g.msrpMinor != null && g.msrpMinor > g.priceMinor ? money(g.msrpMinor) : null,
    money(g.priceMinor),
  ]
  return parts.filter(Boolean).join(', ')
}


/**
 * A product card in the module view: the picture with the grade and saving on
 * it and a round orange action on its corner, then inspected, brand, name and
 * price (the new price struck through when there is a saving).
 */
export function ProductCard({ g, img, width, height = 176, onPress, onAction, actionIcon = 'bag-handle-outline', actionLabel, style }: {
  g: CardGear; img?: string | null; width: number; height?: number; onPress?: () => void
  /** The round button on the picture; opens the card when not given. */
  onAction?: () => void; actionIcon?: IconName; actionLabel?: string; style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const name = g.title.split('·')[0].trim()
  return (
    // The round Buy button is a sibling of the card's button, laid over the picture, not
    // inside it: a button inside a button is one element to VoiceOver and TalkBack, and
    // Buy could not be reached on its own.
    <View style={[{ width }, style]}>
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={cardLabel(g, name)}>
      <View>
        <GearArt uri={img} lens={isLens(g)} brand={g.brandName} width={width} height={height} />
        <GradeBadge code={g.gradeCode} size="sm" style={{ position: 'absolute', top: 8, left: 8 }} />
        {g.savedPct != null && g.savedPct > 0 && <PhotoBadge label={`-${g.savedPct}%`} tone="cta" right />}
      </View>
      <View style={{ marginTop: 18, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="checkmark-circle" size={12} color={t.colors.good} />
          <Txt style={{ color: t.colors.good, fontSize: 11 }}>Inspected · 25 checks</Txt>
        </View>
        {g.brandName && <Txt style={{ color: t.colors.textMuted, fontSize: 11, marginTop: 2 }}>{g.brandName}</Txt>}
        <Txt numberOfLines={2} style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>{name}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          {g.msrpMinor != null && g.msrpMinor > g.priceMinor && (
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, textDecorationLine: 'line-through' }}>{money(g.msrpMinor)}</Txt>
          )}
          <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>{money(g.priceMinor)}</Txt>
        </View>
      </View>
    </Pressable>
      <View style={{ position: 'absolute', right: -4, top: height - 22 }}>
        <RoundIcon icon={actionIcon} label={actionLabel ?? `Buy ${name}`} onPress={onAction ?? onPress} size={36} tone="cta" />
      </View>
    </View>
  )
}

/** A row in a list of places to go: a bold title, a muted line under it, a chevron. */
export function ListRow({ title, sub, onPress, right, last, badge }: {
  title: string; sub?: string; onPress?: () => void; right?: React.ReactNode; last?: boolean
  /** A count that needs attention (unread notifications): shown as an orange pill, and the subtitle turns orange. */
  badge?: number
}) {
  const t = useTheme()
  const hot = !!badge && badge > 0
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={hot ? `${title}, ${badge} new` : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.colors.border, gap: t.space.x3 }}>
      <View style={{ flex: 1 }}>
        <Txt style={{ color: t.colors.text, fontSize: t.size.md + 1, fontWeight: t.weight.bold as never }}>{title}</Txt>
        {sub && <Txt style={{ color: hot ? t.colors.accentText : t.colors.textMuted, fontSize: t.size.xs, marginTop: 2, fontWeight: (hot ? t.weight.bold : t.weight.normal) as never }}>{sub}</Txt>}
      </View>
      {hot && (
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: t.colors.cta, alignItems: 'center', justifyContent: 'center' }}>
          <Txt maxFontSizeMultiplier={TIGHT_FONT_SCALE} style={{ color: t.colors.onCta, fontSize: t.size.xs, fontWeight: t.weight.bold as never }}>{badge! > 99 ? '99+' : badge}</Txt>
        </View>
      )}
      {right}
      {onPress && <Ionicons name="chevron-forward" size={18} color={t.colors.textMuted} />}
    </Pressable>
  )
}

/** A raised surface with the kit's radius and shadow, no border. */
export function Surface({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  return <View style={[{ backgroundColor: t.colors.bgRaised, borderRadius: 14 }, lift(t), style]}>{children}</View>
}
