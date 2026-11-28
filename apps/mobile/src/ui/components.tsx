import { PropsWithChildren, useEffect } from 'react'
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import { colors, fonts, slab, stamp } from './theme'

export function NeonButton({
  label,
  onPress,
  accent = colors.orange,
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
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={() => {
        sound.play('tap')
        onPress()
      }}
      style={({ pressed }) => [
        styles.button,
        solid
          ? { borderColor: colors.ink, backgroundColor: accent, ...slab(5) }
          : { borderColor: accent, backgroundColor: '#17110b66' },
        pressed && styles.pressed,
        (disabled || busy) && styles.disabled,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={solid ? colors.ink : accent} /> : null}
      <Text style={[styles.buttonText, { color: solid ? colors.ink : accent }]}>{label}</Text>
    </Pressable>
  )
}

export function Chip({
  label,
  color = colors.teal,
  style,
}: {
  label: string
  color?: string
  style?: StyleProp<ViewStyle>
}) {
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
  const reducedMotion = useReducedMotion()
  const opacity = useSharedValue(0.35)
  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 0.65
      return
    }
    opacity.value = withRepeat(withTiming(0.85, { duration: 700 }), -1, true)
    return () => cancelAnimation(opacity)
  }, [opacity, reducedMotion])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View accessible={false} style={[styles.shimmer, style, animated]} />
}

/** Full-panel message for empty and error states. */
export function Notice({
  title,
  message,
  accent = colors.teal,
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
    borderRadius: 4,
    borderWidth: 3,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pressed: { transform: [{ translateX: 3 }, { translateY: 3 }], boxShadow: `1px 1px 0px ${colors.ink}` },
  disabled: { opacity: 0.45 },
  buttonText: { fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1.5, textTransform: 'uppercase' },
  chip: {
    borderWidth: 2,
    borderRadius: 3,
    paddingHorizontal: 9,
    paddingVertical: 2,
    backgroundColor: '#17110be0',
  },
  chipText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1 },
  body: { color: colors.text, fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 24, letterSpacing: 0.5, ...stamp(3) },
  shimmer: { backgroundColor: colors.panelRaised, borderRadius: 4 },
  notice: {
    gap: 14,
    alignItems: 'center',
    borderWidth: 3,
    borderRadius: 6,
    backgroundColor: colors.panel,
    padding: 24,
  },
})
