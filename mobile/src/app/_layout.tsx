import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { useColorScheme } from 'react-native';

import { AppUpdateBanner } from '@/components/AppUpdateBanner';
import { SyncStatusBanner } from '@/components/SyncStatusBanner';
import { AppProvider } from '@/context/AppContext';
import { Palette } from '@/constants/palette';

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? Palette.dark : Palette.light;

  return (
    <AppProvider>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.card },
          headerTintColor: c.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="activity-log" options={{ title: 'Activity Log' }} />
        <Stack.Screen name="group/[id]" options={{ title: 'Sub-Group' }} />
        <Stack.Screen name="picnic/new" options={{ title: 'New Plan', presentation: 'modal' }} />
        <Stack.Screen name="picnic/[id]/index" options={{ title: 'Event Details' }} />
        <Stack.Screen name="picnic/[id]/live-map" options={{ title: 'Live Location' }} />
        <Stack.Screen name="picnic/[id]/expenses" options={{ title: 'Expenses & Split' }} />
        <Stack.Screen
          name="picnic/[id]/add-expense"
          options={{ title: 'Add Expense', presentation: 'modal' }}
        />
        <Stack.Screen name="picnic/[id]/activities" options={{ title: 'Schedule & Tasks' }} />
        <Stack.Screen name="picnic/[id]/reminders" options={{ title: 'Reminders & Call All' }} />
        <Stack.Screen name="picnic/[id]/gallery" options={{ title: 'Photos & Spots' }} />
        <Stack.Screen name="picnic/[id]/chat" options={{ title: 'Group Chat & Polls' }} />
      </Stack>
      <SyncStatusBanner />
      <AppUpdateBanner />
    </AppProvider>
  );
}
