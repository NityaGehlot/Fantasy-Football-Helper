// AppNavigator.tsx
import React, { useEffect, useState } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer, NavigatorScreenParams, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Menu, Divider } from 'react-native-paper';
import { Image, Pressable, View, Text } from 'react-native';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { accountDisplay } from './services/accountDisplay';
import { disableWebPush } from './services/webPush';

import HomeScreen from './screens/HomeScreen';
import FantasyScreen from './screens/FantasyScreen';
import ChatBotScreen from './screens/ChatBotScreen';
import PlayerDetailsScreen from "./screens/PlayerDetailsScreen";
import DefenseRosterScreen from "./screens/DefenseRosterScreen";
import ComparePlayerScreen from "./screens/ComparePlayerScreen";
import TradeIdeasScreen from "./screens/TradeIdeasScreen";
import ExtensionScreen from "./screens/ExtensionScreen";
import FollowingScreen from "./screens/FollowingScreen";
import LeaguesModal from './components/LeaguesModal';
import BrandMark from './components/BrandMark';
import NotificationBell from './components/NotificationBell';
import HelpAssistant from './components/HelpAssistant';
import Tutorial from './components/Tutorial';
import { openTutorial } from './services/onboarding';
import { navigationRef } from './navigationRef';
import { NotificationProvider } from './context/NotificationContext';
import { ChatProvider, useChat } from './context/ChatContext';
import MessagesScreen from './screens/MessagesScreen';
import JoinLinkHandler from './components/JoinLinkHandler';
import ChatScreen from './screens/ChatScreen';

import { FantasyProvider, useFantasy } from './context/FantasyContext';
import { useTheme, useThemedStyles, type ThemeMode } from './context/ThemeContext';
import { auth } from './services/firebase';
import { type Palette } from './theme';

export type TabParamList = {
  Home: undefined;
  // lineupCheck: open the lineup check sheet (any changing value)
  Fantasy: { lineupCheck?: number } | undefined;
  Trades: undefined;
  Messages: undefined;
  // ask: question to send to the AI once the league in leagueId is open
  ChatBot: { ask?: string; leagueId?: string; nonce?: number } | undefined;
  Madden: undefined; // tab currently disabled below
};

const Tab = createBottomTabNavigator<TabParamList>();

/**
 * ============================
 * NAVIGATION TYPE DEFINITIONS
 * ============================
 */

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<TabParamList> | undefined;
  PlayerDetails: {
    player: any;
    stats: any;
    week?: number;
    fantasyPoints: number;
  };
  DefenseRoster: {
    team: string;
    week: number;
  };
  ComparePlayer: {
    player?: any;
    allWeeksStats?: any;
  };
  Extension: undefined;
  // Players and teams you follow, organized by your team / free agents / other teams
  Following: undefined;
  // One league or one-to-one chat; draftTrade attaches a trade to the next message
  Chat: { chatId: string; draftTrade?: import('./services/leagueChatCore').TradeCard };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const APPEARANCE: { mode: ThemeMode; label: string; icon: string }[] = [
  { mode: 'light', label: 'Light', icon: 'white-balance-sunny' },
  { mode: 'dark', label: 'Dark', icon: 'weather-night' },
  { mode: 'system', label: 'Match device', icon: 'theme-light-dark' },
];

/**
 * Top-right settings menu (gear): leagues, browser extension, appearance, app tour
 */
function SettingsMenu() {
  const { colors, mode, setMode } = useTheme();
  const [visible, setVisible] = useState(false);
  const [showLeagues, setShowLeagues] = useState(false);
  const closeMenu = () => setVisible(false);

  return (
    <>
      <Menu
        visible={visible}
        onDismiss={closeMenu}
        anchor={
          <Pressable onPress={() => setVisible(true)} style={{ marginRight: 10 }} accessibilityLabel="Settings">
            <Ionicons name="settings-outline" size={24} color={colors.text} />
          </Pressable>
        }
      >
        <Menu.Item
          leadingIcon="trophy-outline"
          onPress={() => {
            closeMenu();
            setShowLeagues(true);
          }}
          title="Leagues"
        />
        <Menu.Item
          leadingIcon="puzzle-outline"
          onPress={() => {
            closeMenu();
            if (navigationRef.isReady()) navigationRef.navigate('Extension');
          }}
          title="Browser extension"
        />
        <Divider />
        <Text style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2, fontSize: 11, fontWeight: '800', color: colors.textMuted, letterSpacing: 0.8 }}>
          APPEARANCE
        </Text>
        {APPEARANCE.map(a => (
          <Menu.Item
            key={a.mode}
            leadingIcon={a.icon}
            trailingIcon={mode === a.mode ? 'check' : undefined}
            onPress={() => {
              setMode(a.mode);
              closeMenu();
            }}
            title={a.label}
          />
        ))}
        <Divider />
        <Menu.Item
          leadingIcon="map-marker-path"
          onPress={() => {
            closeMenu();
            openTutorial();
          }}
          title="App tour"
        />
      </Menu>

      <LeaguesModal visible={showLeagues} onClose={() => setShowLeagues(false)} />
    </>
  );
}

/** The signed-in account, kept current (photo and email can arrive after first render). */
function useCurrentUser() {
  const [user, setUser] = useState(auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return user;
}

/**
 * Top-right profile button: your Google photo (or your initial); shows who you're signed in as
 * and Log Out.
 */
function AccountMenu() {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const user = useCurrentUser();
  const { photoURL, initial, email } = accountDisplay(user);
  const showPhoto = !!photoURL && !photoFailed;

  return (
    <Menu
      visible={visible}
      onDismiss={() => setVisible(false)}
      anchor={
        <Pressable onPress={() => setVisible(true)} style={{ marginRight: 12 }} accessibilityLabel="Account">
          {showPhoto ? (
            <Image
              source={{ uri: photoURL! }}
              onError={() => setPhotoFailed(true)}
              // Google's photo links refuse some referrers
              {...({ referrerPolicy: 'no-referrer' } as any)}
              style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.border }}
              accessibilityLabel="Your profile picture"
            />
          ) : (
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800', fontSize: 14 }}>{initial}</Text>
            </View>
          )}
        </Pressable>
      }
    >
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, maxWidth: 280 }}>
        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textMuted, letterSpacing: 0.8 }}>SIGNED IN AS</Text>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 }} numberOfLines={1}>
          {email || 'Unknown account'}
        </Text>
      </View>
      <Divider />
      <Menu.Item leadingIcon="logout" onPress={async () => {
        setVisible(false);
        // Stop this browser's push for the account first, so the next person here doesn't get it.
        await disableWebPush(auth.currentUser?.uid ?? null).catch(() => undefined);
        signOut(auth);
      }} title="Log Out" />
    </Menu>
  );
}

/**
 * Bottom Tab Navigator
 */
function TabNavigator() {
  const { unreadBotMessages, isChatTyping, unreadTradeIdeas } = useFantasy();
  const { unreadCount: unreadChats } = useChat();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: true,
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <HelpAssistant />
            <NotificationBell />
            <SettingsMenu />
            <AccountMenu />
          </View>
        ),
        tabBarIcon: ({ color, size, focused }) => {
          const icons: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
            Home: ['home', 'home-outline'],
            Fantasy: ['american-football', 'american-football-outline'],
            Trades: ['swap-horizontal', 'swap-horizontal-outline'],
            ChatBot: ['chatbubble-ellipses', 'chatbubble-ellipses-outline'],
            Messages: ['chatbubbles', 'chatbubbles-outline'],
            Madden: ['game-controller', 'game-controller-outline'],
          };
          const iconName = (icons[route.name] ?? icons.Home)[focused ? 0 : 1];

          const showBadge =
            (route.name === 'ChatBot' && !focused && (isChatTyping || unreadBotMessages > 0)) ||
            (route.name === 'Trades' && !focused && unreadTradeIdeas > 0) ||
            (route.name === 'Messages' && unreadChats > 0);
          const badgeCount = route.name === 'Trades' ? unreadTradeIdeas : route.name === 'Messages' ? unreadChats : unreadBotMessages;
          const badgeText =
            route.name === 'ChatBot' && isChatTyping ? '...' : badgeCount > 9 ? '9+' : String(badgeCount);

          return (
            <View style={styles.tabIconWrapper}>
              <Ionicons name={iconName} size={size} color={color} />
              {showBadge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badgeText}</Text>
                </View>
              ) : null}
            </View>
          );
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontWeight: '600' },
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontWeight: '800', color: colors.text },
        headerShadowVisible: false,
      })}
    >
      {/* Home's top bar carries the logo; other tabs keep plain titles. */}
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ headerLeft: () => <View style={{ marginLeft: 16 }}><BrandMark size={28} /></View> }}
      />
      <Tab.Screen name="Fantasy" component={FantasyScreen} />
      <Tab.Screen name="Trades" component={TradeIdeasScreen} options={{ title: 'Trade Agent', tabBarLabel: 'Trades' }} />
      <Tab.Screen name="Messages" component={MessagesScreen} />
      <Tab.Screen name="ChatBot" component={ChatBotScreen} options={{ title: 'AI Assistant', tabBarLabel: 'Assistant' }} />
      {/* <Tab.Screen name="Madden" component={MaddenScreen} /> */}
    </Tab.Navigator>
  );
}

/**
 * =====================
 * Main App navigator
 * =====================
 */
export default function AppNavigator() {
  const { colors, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <NavigationContainer theme={navTheme} ref={navigationRef}>
      <FantasyProvider>
        <NotificationProvider>
        <ChatProvider>
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTitleStyle: { fontWeight: '800', color: colors.text },
            headerTintColor: colors.primary,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="MainTabs" component={TabNavigator} options={{ headerShown: false }} />
          <Stack.Screen name="PlayerDetails" component={PlayerDetailsScreen} options={{ title: "Player Details" }} />
          <Stack.Screen name="DefenseRoster" component={DefenseRosterScreen} options={{ title: "Defense Roster" }} />
          <Stack.Screen name="ComparePlayer" component={ComparePlayerScreen} options={{ title: "Compare Players" }} />
          <Stack.Screen name="Extension" component={ExtensionScreen} options={{ title: "Browser extension" }} />
          <Stack.Screen name="Following" component={FollowingScreen} options={{ title: "Following" }} />
          <Stack.Screen name="Chat" component={ChatScreen} options={{ title: "Chat" }} getId={({ params }) => params?.chatId} />
        </Stack.Navigator>
        <Tutorial />
        <JoinLinkHandler />
        </ChatProvider>
        </NotificationProvider>
      </FantasyProvider>
    </NavigationContainer>
  );
}

/**
 * =====================
 * Styles
 * =====================
 */
const makeStyles = (c: Palette) => ({
  tabIconWrapper: { width: 26, height: 26, alignItems: 'center' as const, justifyContent: 'center' as const },
  badge: { position: 'absolute' as const, top: -6, right: -12, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: c.danger, alignItems: 'center' as const, justifyContent: 'center' as const },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' as const },
});
