import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/Colors';

interface MemberAvatarProps {
  name: string;
  size?: number;
}

export default function MemberAvatar({ name, size = 40 }: MemberAvatarProps) {
  const initials = name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={styles.initials}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: Colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  initials: { color: Colors.primary, fontWeight: '700' },
});
