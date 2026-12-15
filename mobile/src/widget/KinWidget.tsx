import { AppState } from 'react-native'
import { FlexWidget, requestWidgetUpdate, TextWidget, type WidgetTaskHandler } from 'react-native-android-widget'
import { widgetLines } from './lines'

// Android home-screen widget (config: app.json → react-native-android-widget plugin, name "Kin").
// Refreshes every 30 min (OS minimum) and whenever Kin goes to the background.
const text = (t: string, fontSize: number, color: `#${string}` = '#f5f5f7') => (
  <TextWidget text={t} style={{ fontSize, color }} />
)

function KinWidget({ lines }: { lines: [string, string] | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#1f1f1f',
        borderRadius: 24,
        padding: 16,
        justifyContent: 'space-between',
      }}
    >
      {text('Kin', 14, '#a0a0a8')}
      {lines ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          {text(lines[0], 26)}
          {text(lines[1], 13, '#a0a0a8')}
          {text('Data by CoinGecko', 10, '#a0a0a8')}
        </FlexWidget>
      ) : (
        text('Open Kin to set up', 16)
      )}
    </FlexWidget>
  )
}

const render = async () => <KinWidget lines={await widgetLines()} />

export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_ADDED' || widgetAction === 'WIDGET_UPDATE' || widgetAction === 'WIDGET_RESIZED')
    renderWidget(await render())
}

AppState.addEventListener('change', (s) => {
  if (s === 'background') requestWidgetUpdate({ widgetName: 'Kin', renderWidget: render }).catch(() => {})
})
