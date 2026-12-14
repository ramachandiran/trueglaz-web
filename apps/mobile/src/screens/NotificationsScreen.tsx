import { notify } from '../components/Confirm'
import { useEffect, useState } from 'react'
import { FlatList, Pressable, RefreshControl, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, dateTime, relative, useApi, type Notification, type Theme } from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { Muted } from '../components/ui'
import { EmptyState, LoadError, SkeletonList } from '../components/States'
import { BottomSheet } from '../components/BottomSheet'
import { Button } from '../components/form'
import { openLink, routeForLink } from '../linking'

type IconName = React.ComponentProps<typeof Ionicons>['name']

/** Icon + colour per notification category, so a payout reads differently from a security alert at a glance. */
function categoryStyle(category: string, t: Theme): { icon: IconName; fg: string; bg: string } {
  switch (category) {
    case 'payouts': return { icon: 'cash-outline', fg: t.colors.good, bg: t.colors.goodSoft }
    case 'security': return { icon: 'shield-outline', fg: t.colors.bad, bg: t.colors.badSoft }
    case 'selling': return { icon: 'pricetag-outline', fg: t.colors.accent, bg: t.colors.accentSoft }
    case 'buying': return { icon: 'bag-handle-outline', fg: t.colors.warn, bg: t.colors.warnSoft }
    default: return { icon: 'notifications-outline', fg: t.colors.textMuted, bg: t.colors.bgSunken }
  }
}

export function NotificationsScreen({ navigation }: { navigation: any }) {
  const t = useTheme()
  const { data, error, loading, reload } = useApi(() => api.notifications(), [])

  useEffect(() => navigation.addListener('focus', reload), [navigation, reload])

  // Tapping shows the whole message in a sheet and marks it read; the sheet
  // then offers to open what it is about (TG-106).
  const [shown, setShown] = useState<Notification | null>(null)
  const open = (n: Notification) => {
    if (!n.readAt) api.markNotificationRead(n.id).then(reload).catch(() => {})
    setShown(n)
  }
  const goTo = (n: Notification) => { setShown(null); openLink(navigation, n.link) }
  // Pressed on purpose, so a failure is said out loud (offline, TG-156), not swallowed.
  const markAll = () => { api.markAllNotificationsRead().then(reload).catch((e) => notify("Couldn't mark them read", (e as Error).message)) }

  const items = data?.items ?? []
  const anyUnread = (data?.unread ?? 0) > 0

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: t.space.x4, paddingTop: t.space.x3, paddingBottom: t.space.x1, minHeight: 36 }}>
        <Muted size={t.size.sm}>{anyUnread ? `${data?.unread} new` : items.length ? 'All read' : ''}</Muted>
        {anyUnread && (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={markAll}>
            <Txt style={{ color: t.colors.accentText, fontWeight: t.weight.medium as never }}>Mark all read</Txt>
          </Pressable>
        )}
      </View>

      {error && !data && <LoadError error={error} what="your notifications" onRetry={reload} />}
      {loading && !data && !error && <SkeletonList rows count={6} />}

      {data && (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ padding: t.space.x4, paddingTop: t.space.x2, gap: t.space.x3 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={t.colors.accent} />}
          ListEmptyComponent={<EmptyState icon="notifications-outline" tone="good" gesture="none" badge title="You're all caught up"
            body="Order updates, price drops on gear you want, and news about what you sell appear here."
            secondary={{ label: 'Choose what you hear about', onPress: () => navigation.navigate('NotificationSettings') }} style={{ paddingTop: t.space.x7 }} />}
          renderItem={({ item: n }) => {
            const unread = !n.readAt
            const cs = categoryStyle(n.category, t)
            return (
              <Pressable onPress={() => open(n)}
                accessibilityRole={routeForLink(n.link) ? 'link' : 'button'}
                style={{
                  flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start',
                  backgroundColor: unread ? t.colors.bgRaised : t.colors.bg,
                  borderWidth: 1, borderColor: unread ? t.colors.borderStrong : t.colors.border,
                  borderRadius: 16, padding: 14,
                }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: cs.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={cs.icon} size={19} color={cs.fg} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x2 }}>
                    <Txt numberOfLines={1} style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.md, flex: 1 }}>{n.title}</Txt>
                    {unread && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.accent }} />}
                  </View>
                  <Muted size={t.size.sm} style={{ marginTop: 3, lineHeight: 19 }}>{n.body}</Muted>
                  <Muted size={t.size.xs} style={{ marginTop: 5 }}>{relative(n.at)}</Muted>
                </View>
                {routeForLink(n.link) && <Ionicons name="chevron-forward" size={16} color={t.colors.textMuted} style={{ alignSelf: 'center' }} />}
              </Pressable>
            )
          }}
        />
      )}

      {shown && (() => {
        const cs = categoryStyle(shown.category, t)
        const where = routeForLink(shown.link)
        return (
          <BottomSheet onClose={() => setShown(null)} scroll footer={(
            <>
              {where && <Button label={actionLabel(shown.link)} variant="cta" onPress={() => goTo(shown)} />}
              <Button label="Close" variant="ghost" onPress={() => setShown(null)} />
            </>
          )}>
            <View style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'center' }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: cs.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={cs.icon} size={21} color={cs.fg} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{shown.title}</Txt>
                <Muted size={t.size.xs}>{dateTime(shown.at)} · {relative(shown.at)}</Muted>
              </View>
            </View>
            <Txt style={{ color: t.colors.text, fontSize: t.size.md, lineHeight: 22 }}>{shown.body}</Txt>
          </BottomSheet>
        )
      })()}
    </View>
  )
}

/** What the button in the sheet says, from where the link goes. */
function actionLabel(link?: string | null): string {
  const head = link?.split(/[/?#]/).filter(Boolean)[0]
  switch (head) {
    case 'orders': return 'View order'
    case 'listings': return 'View listing'
    case 'items': case 'sell': return 'View item'
    case 'vault': return 'Open vault'
    case 'profile': {
      const where = link?.split('#')[1]
      return where === 'identity' ? 'Open identity check' : where === 'pan' ? 'Open PAN card' : where === 'bank' ? 'Open payout account' : 'Open profile'
    }
    case 'wishlist': return 'Open wishlist'
    case 'catalog': return 'Browse the shop'
    default: return 'Open'
  }
}
