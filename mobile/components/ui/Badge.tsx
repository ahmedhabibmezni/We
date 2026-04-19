import { View, Text, StyleSheet } from 'react-native';

type Status = 'recruiting' | 'active' | 'completed' | 'suspended' | 'cancelled';

interface BadgeProps {
  status: Status;
  label?: string;
}

const STATUS_CONFIG: Record<Status, { bg: string; text: string; defaultLabel: string }> = {
  recruiting: { bg: '#DBEAFE', text: '#1D4ED8', defaultLabel: 'Recrutement' },
  active:     { bg: '#E1F5EE', text: '#085041', defaultLabel: 'Active' },
  completed:  { bg: '#F3F4F6', text: '#6B7280', defaultLabel: 'Terminée' },
  suspended:  { bg: '#FEF3C7', text: '#92400E', defaultLabel: 'Suspendue' },
  cancelled:  { bg: '#FEE2E2', text: '#991B1B', defaultLabel: 'Annulée' },
};

export function Badge({ status, label }: BadgeProps) {
  const config = STATUS_CONFIG[status];

  return (
    <View style={[styles.badge, { backgroundColor: config.bg }]}>
      <Text style={[styles.label, { color: config.text }]}>
        {label ?? config.defaultLabel}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
});
