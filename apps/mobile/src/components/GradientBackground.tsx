import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type ViewProps } from 'react-native';

type Variant = 'hero' | 'app';

// Cool navy → blue gradients matching the reference fitness/nutrition app.
// `hero`: brighter blue at top fading to deep navy (marketing / auth screens).
// `app`: a subtle navy lift, for content screens that still feel like a gradient.
const GRADIENTS: Record<Variant, [string, string, ...string[]]> = {
  hero: ['#173e63', '#102d49', '#0b1626'],
  app: ['#0e2036', '#0c1a2c', '#0b1626'],
};

export function GradientBackground({
  children,
  variant = 'hero',
  style,
  ...rest
}: ViewProps & { variant?: Variant }) {
  return (
    <View style={[{ flex: 1, backgroundColor: '#0b1626' }, style]} {...rest}>
      <LinearGradient
        colors={GRADIENTS[variant]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}
