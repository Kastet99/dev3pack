import { PropsWithChildren, useEffect } from 'react'
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import { colors, fonts } from './theme'

export function NeonButton({
  label,
  onPress,
  accent = colors.magenta,
  kind = 'solid',
  disabled,
  busy,
  style,
}: {
  label: string
  onPress: () => void
  accent?: string
  kind?: 'solid' | 'ghost'
  disabled?: boolean
  busy?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const sound = useSound()
  const solid = kind === 'solid'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => {
        sound.play('tap')
        onPress()
      }}
      style={({ pressed }) => [
        styles.button,
        { borderColor: accent, backgroundColor: solid ? accent : 'transparent' },
        solid && { boxShadow: `0px 0px 18px ${accent}88` },
        pressed && styles.pressed,
        (disabled || busy) && styles.disabled,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={solid ? colors.bg : accent} /> : null}
      <Text style={[styles.buttonText, { color: solid ? colors.bg : accent }]}>{label}</Text>
    </Pressable>
  )
}

export function Chip({ label, color = colors.cyan, style }: { label: string; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.chip, { borderColor: color }, style]}>
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </View>
  )
}

export function Body({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.body, style]}>{children}</Text>
}

export function Title({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.title, style]}>{children}</Text>
}

/** Loading placeholder that breathes, shaped by `style`. */
export function Shimmer({ style }: { style?: StyleProp<ViewStyle> }) {
  const opacity = useSharedValue(0.35)
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.85, { duration: 700 }), -1, true)
  }, [opacity])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View style={[styles.shimmer, style, animated]} />
}

/** Full-panel message for empty and error states. */
export function Notice({
  title,
  message,
  accent = colors.cyan,
  actions,
}: {
  title: string
  message: string
  accent?: string
  actions?: { label: string; onPress: () => void }[]
}) {
  return (
    <View style={[styles.notice, { borderColor: accent }]}>
      <Title style={{ color: accent, textAlign: 'center' }}>{title}</Title>
      <Body style={{ textAlign: 'center' }}>{message}</Body>
      {actions?.map((action, i) => (
        <NeonButton
          key={action.label}
          accent={accent}
          kind={i === 0 ? 'solid' : 'ghost'}
          label={action.label}
          onPress={action.onPress}
          style={{ alignSelf: 'stretch' }}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.45 },
  buttonText: { fontFamily: fonts.heading, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase' },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#0b0724cc',
  },
  chipText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1 },
  body: { color: colors.text, fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 19, letterSpacing: 1 },
  shimmer: { backgroundColor: colors.panelRaised, borderRadius: 16 },
  notice: {
    gap: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 22,
    backgroundColor: colors.panel,
    padding: 24,
  },
})
