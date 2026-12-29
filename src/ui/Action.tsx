import { Pressable, Text } from 'react-native';
import { useReader } from './AppState';

type Props = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  selected?: boolean;
  disabled?: boolean;
  hint?: string;
};
export function Action({ label, primary, selected, disabled, hint, onPress }: Props) {
  const { colors } = useReader();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: primary ? 17 : 12,
        paddingVertical: 11,
        minHeight: 44,
        borderRadius: 23,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: primary ? colors.accent : selected ? colors.selected : 'transparent',
        opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
      })}
    >
      <Text
        style={{
          fontWeight: '600',
          fontSize: 15,
          color: primary ? colors.contrast : colors.accent,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
