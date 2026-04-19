import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../constants/Colors';
import { Button } from './Button';

interface EmptyStateProps {
  icon?: React.ReactNode;
  message: string;
  subMessage?: string;
  ctaLabel?: string;
  onCta?: () => void;
}

export function EmptyState({ icon, message, subMessage, ctaLabel, onCta }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      {icon && <View style={styles.iconWrapper}>{icon}</View>}
      <Text style={styles.message}>{message}</Text>
      {subMessage && <Text style={styles.subMessage}>{subMessage}</Text>}
      {ctaLabel && onCta && (
        <Button label={ctaLabel} onPress={onCta} style={styles.cta} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  iconWrapper: {
    marginBottom: 16,
  },
  message: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  subMessage: {
    fontSize: 14,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 4,
  },
  cta: {
    marginTop: 20,
    paddingHorizontal: 32,
  },
});
