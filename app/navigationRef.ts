// app/navigationRef.ts
// Lets code outside a screen (notifications) open a screen.

import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef<any>();

export function openTab(screen: 'Home' | 'Fantasy' | 'Trades' | 'Messages' | 'ChatBot', params?: Record<string, unknown>) {
  if (navigationRef.isReady()) navigationRef.navigate('MainTabs', { screen, params });
}

/** Open a tour stop: one of the bottom tabs, or a page on top of them. */
export function openTourStop(stop: 'Home' | 'Fantasy' | 'Trades' | 'ChatBot' | 'Extension') {
  if (!navigationRef.isReady()) return;
  if (stop === 'Extension') {
    if (navigationRef.getCurrentRoute()?.name !== 'Extension') navigationRef.navigate('Extension');
  } else {
    openTab(stop);
  }
}
