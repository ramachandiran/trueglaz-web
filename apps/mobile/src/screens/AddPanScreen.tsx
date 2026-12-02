import { api, useApi } from '@trueglaz/core'
import { FormScroll } from '../components/FormScroll'
import { PanCard } from '../components/PanCard'
import { StatusHero } from '../components/StatusViews'
import { Loading } from '../components/ui'
import { Button } from '../components/form'
import { useTheme } from '../theme/ThemeContext'

/** TG-225: add (or re-add) the PAN, for a seller who already sells. */
export function AddPanScreen({ navigation }: { navigation: any }) {
  const t = useTheme()
  const pan = useApi(() => api.pan(), [])
  const kyc = useApi(() => api.myKyc(), [])
  const done = pan.data && (pan.data.status === 'submitted' || pan.data.status === 'verified')
  return (
    <FormScroll style={{ flex: 1, backgroundColor: t.colors.bg }} contentContainerStyle={{ padding: t.space.x4, gap: t.space.x4, paddingBottom: t.space.x7 }}>
      {!pan.data && pan.loading && <Loading />}
      {done && (
        <StatusHero tone="good" badge="Saved" title={`Your PAN ${pan.data!.masked ?? ''} is on file`}
          body="Thank you. Payouts that were waiting for it are on their way.">
          <Button label="Back to selling" onPress={() => navigation.goBack()} />
        </StatusHero>
      )}
      {pan.data && !done && (
        <PanCard current={pan.data} defaultName={kyc.data?.legalName ?? null} onSaved={() => pan.reload()} />
      )}
    </FormScroll>
  )
}
