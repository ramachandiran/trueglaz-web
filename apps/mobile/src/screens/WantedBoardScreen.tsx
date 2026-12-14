import { useMemo, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, isSeller, money, useApi, useSession, type Theme, type WantedMatch, type WantedRequest } from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { mobileFontFamily } from '../theme/fonts'
import { GradeBadge, PageTitle, Pill, lift } from '../components/kit'
import { ModelThumb, useModelImages } from '../components/ModelImage'
import { EmptyState, LoadError, SkeletonList } from '../components/States'

/** "ends in 12 days", for a request that leaves the board two weeks after it went up. */
export function endsIn(at: string | null | undefined): string | null {
  if (!at) return null
  const days = Math.ceil((new Date(at).getTime() - Date.now()) / 86_400_000)
  if (days < 0) return null
  return days === 0 ? 'ends today' : days === 1 ? 'ends tomorrow' : `ends in ${days} days`
}
const asked = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '')

/**
 * The Wanted board (TG-327): what buyers are looking for and the shop does not have. It was on the website
 * only. A seller deciding what to send in sees which asks their own gear answers; anyone signed in can ask
 * for something themselves (that is the Wishlist). Nobody's name is ever shown.
 */
export function WantedBoardScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const { session } = useSession()
  const seller = isSeller(session)
  const board = useApi(() => api.wantedBoard(), [])
  const mine = useApi(() => (seller ? api.sellerHome() : Promise.resolve(null)), [session?.userId, seller])
  const pictures = useModelImages()
  const [term, setTerm] = useState('')

  const matches = useMemo(() => new Map<string, WantedMatch>((mine.data?.wantedMatches ?? []).map((m) => [m.requestId, m])), [mine.data])
  const rank = (r: WantedRequest) => (matches.get(r.id)?.kind === 'match' ? 0 : matches.get(r.id) ? 1 : 2)
  const rows = useMemo(
    () => (board.data ?? []).filter((r) => r.wanted.toLowerCase().includes(term.trim().toLowerCase())).sort((a, b) => rank(a) - rank(b)),
    [board.data, term, matches], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: insets.top }}>
      <PageTitle title="Wanted" sub="What buyers are looking for and the shop does not have. If you have it, it has a home before you send it in."
        back={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView contentContainerStyle={{ padding: t.space.x4, paddingTop: t.space.x2, gap: t.space.x3, paddingBottom: t.space.x7 }} keyboardShouldPersistTaps="handled">
        {session && (
          <Pressable onPress={() => navigation.navigate('Wishlist')} accessibilityRole="button"
            style={[{ backgroundColor: t.colors.bgRaised, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, lift(t)]}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.colors.cta, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="heart" size={20} color={t.colors.onCta} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Looking for something?</Txt>
              <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>Ask for it on your Wishlist. We tell you when it is in.</Txt>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.colors.textMuted} />
          </Pressable>
        )}

        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: t.space.x2, backgroundColor: t.colors.bgRaised, borderRadius: t.radius.pill, paddingHorizontal: t.space.x4, minHeight: 48 }, lift(t)]}>
          <Ionicons name="search" size={18} color={t.colors.textMuted} />
          <TextInput value={term} onChangeText={setTerm} placeholder="Search the board…" placeholderTextColor={t.colors.textMuted}
            accessibilityLabel="Search the board" style={{ flex: 1, color: t.colors.text, fontFamily: mobileFontFamily.regular, fontSize: 14 }} />
        </View>

        {board.loading && !board.data && <SkeletonList count={3} style={{ padding: 0 }} />}
        {board.error && !board.data && <LoadError error={board.error} what="the board" onRetry={board.reload} style={{ padding: 0 }} />}

        {board.data && board.data.length === 0 && (
          <EmptyState compact icon="search-outline" tone="neutral" title="Nobody is asking for anything yet"
            body="When a buyer asks for something we do not have, it appears here once a person has read it." />
        )}
        {board.data && board.data.length > 0 && (
          <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, marginLeft: 4 }}>
            {term ? `${rows.length} of ${board.data.length}` : board.data.length} {board.data.length === 1 ? 'request' : 'requests'} on the board
          </Txt>
        )}
        {term && board.data && board.data.length > 0 && rows.length === 0 && (
          <EmptyState compact icon="search-outline" tone="neutral" title="Nothing matches that" body={`No one is looking for “${term}” right now.`} />
        )}

        {rows.map((r) => (
          <BoardCard key={r.id} t={t} r={r} match={matches.get(r.id)} seller={seller} image={pictures.byId(r.productModelId)}
            onItem={(id) => navigation.navigate('SellerItem', { id })} onConsign={() => navigation.navigate('NewItem', r.productModelId ? { wantedModelId: r.productModelId } : { wantedText: r.wanted })} />
        ))}
      </ScrollView>
    </View>
  )
}

function BoardCard({ t, r, match, seller, image, onItem, onConsign }: {
  t: Theme; r: WantedRequest; match?: WantedMatch; seller: boolean; image: ReturnType<ReturnType<typeof useModelImages>['byId']>
  onItem: (id: string) => void; onConsign: () => void
}) {
  const end = endsIn(r.expiresAt)
  const good = match?.kind === 'match'
  return (
    <View style={[{ backgroundColor: t.colors.bgRaised, borderRadius: 18, padding: 14, gap: 10, borderWidth: match ? 2 : 0, borderColor: good ? t.colors.good : t.colors.borderStrong, borderStyle: match && !good ? 'dashed' : 'solid' }, lift(t)]}>
      {match && (
        <Pressable onPress={() => onItem(match.itemId)} accessibilityRole="button"
          accessibilityLabel={`${good ? 'You have this' : 'You have a similar one'}, ${match.sku}. Open it.`}
          style={{ backgroundColor: good ? t.colors.goodSoft : t.colors.warnSoft, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12, gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt style={{ color: good ? t.colors.good : t.colors.warn, fontWeight: t.weight.bold as never }}>{good ? '★ You have this' : 'You have a similar one'}</Txt>
            <Txt style={{ color: good ? t.colors.good : t.colors.warn, fontSize: t.size.xs, fontFamily: t.font.mono }}>{match.sku}</Txt>
          </View>
          {!good && <Txt style={{ color: t.colors.warn, fontSize: t.size.xs }}>{match.reason}</Txt>}
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <ModelThumb image={image} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Txt numberOfLines={2} style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>{r.wanted}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.sm }}>{r.maxPriceMinor != null ? `up to ${money(r.maxPriceMinor)}` : 'No budget given'}</Txt>
            {r.minGradeCode && (<><GradeBadge code={r.minGradeCode} size="sm" /><Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>or better</Txt></>)}
          </View>
        </View>
      </View>
      {r.note ? <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontStyle: 'italic' }}>“{r.note}”</Txt> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, flex: 1 }}>Asked {asked(r.createdAt)}{end ? ` · ${end}` : ''}</Txt>
        {match ? <Pill label="Open my item" small variant={good ? 'primary' : 'ghost'} onPress={() => onItem(match.itemId)} />
          : seller ? <Pill label="Consign one" small variant="ghost" onPress={onConsign} /> : null}
      </View>
    </View>
  )
}
