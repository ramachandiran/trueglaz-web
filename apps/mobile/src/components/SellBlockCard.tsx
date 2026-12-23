import type { SellBlock } from '@trueglaz/core'
import { useTheme } from '../theme/ThemeContext'
import { Button } from './form'
import { Txt } from './Txt'
import { Card, Muted, SectionTitle } from './ui'

/** The screen that fixes each reason. The API's own links are for the website. */
const FIX: Record<string, string> = {
  pan_reupload_needed: 'AddPan', identity_needed: 'StartSelling', identity_redo: 'StartSelling', identity_failed: 'StartSelling', identity_expired: 'StartSelling',
}

/** Why this seller cannot send in an item now, and the way to fix it (TG-411). */
export function SellBlockCard({ block, navigation }: { block: SellBlock; navigation: any }) {
  const t = useTheme()
  const screen = FIX[block.code]
  return (
    <Card style={{ gap: t.space.x3, borderColor: t.colors.warn }}>
      <SectionTitle>{block.title}</SectionTitle>
      {block.reason && <Txt style={{ color: t.colors.text }}>Our team said: “{block.reason}”</Txt>}
      <Txt style={{ color: t.colors.text }}>{block.message}</Txt>
      {block.code !== 'selling_not_approved' && <Muted>Items already with us or on sale carry on as they are.</Muted>}
      {screen && block.action && <Button label={block.action} variant="cta" onPress={() => navigation.navigate(screen)} />}
      {block.code === 'too_many_waiting' && <Button label="See my items" variant="cta" onPress={() => navigation.navigate('Tabs', { screen: 'Sell' })} />}
    </Card>
  )
}
