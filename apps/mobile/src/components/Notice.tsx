import Ionicons from '@expo/vector-icons/Ionicons'
import { View } from 'react-native'
import { useTheme } from '../theme/ThemeContext'
import { Txt } from './Txt'

/** TG-375/376: an outcome or what happens next, at the top of the item. */
export function Notice({ tone, icon, title, body, actions }: {
  tone: 'good' | 'warn'; icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string; actions?: React.ReactNode
}) {
  const t = useTheme()
  const fg = tone === 'good' ? t.colors.good : t.colors.warn
  return (
    <View style={{ backgroundColor: tone === 'good' ? t.colors.goodSoft : t.colors.warnSoft, borderRadius: 14, padding: t.space.x3, gap: t.space.x3 }}>
      <View accessibilityRole="summary" style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start' }}>
        <Ionicons name={icon} size={20} color={fg} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{title}</Txt>
          <Txt style={{ color: t.colors.text, fontSize: t.size.sm, lineHeight: 20 }}>{body}</Txt>
        </View>
      </View>
      {actions}
    </View>
  )
}
