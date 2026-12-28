import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';

export default function IndexGate() {
  const { ready, currentUser } = useApp();
  const c = usePalette();

  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return <Redirect href={currentUser ? '/(tabs)' : '/login'} />;
}
