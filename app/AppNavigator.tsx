// AppNavigator.tsx
import React, { useEffect, useRef, useState } from 'react';
import { BottomTabBar, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Feather } from '@expo/vector-icons';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer, NavigatorScreenParams, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { Ionicons, paperIcon } from './components/Icon';
import AppIcon, { type AppIconName } from './components/AppIcons';
import { Menu, Divider } from 'react-native-paper';
import { Image, Pressable, View, Text, useWindowDimensions } from 'react-native';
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
import HeaderIconButton from './components/HeaderIconButton';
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
import { CONTENT_MAX_WIDTH, type Palette } from './theme';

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

const APPEARANCE: { mode: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'light', label: 'Light', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  { mode: 'system', label: 'Match device', icon: 'desktop-outline' },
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
          <HeaderIconButton icon="settings-outline" label="Settings" onPress={() => setVisible(true)} />
        }
      >
        <Menu.Item
          leadingIcon={paperIcon('trophy-outline')}
          onPress={() => {
            closeMenu();
            setShowLeagues(true);
          }}
          title="Leagues"
        />
        <Menu.Item
          leadingIcon={paperIcon('extension-puzzle-outline')}
          onPress={() => {
            closeMenu();
            if (navigationRef.isReady()) navigationRef.navigate('Extension');
          }}
          title="Browser extension"
        />
        <Divider />
        <Text style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2, fontSize: 12, fontWeight: '600', color: colors.textMuted }}>
          Appearance
        </Text>
        {APPEARANCE.map(a => (
          <Menu.Item
            key={a.mode}
            leadingIcon={paperIcon(a.icon)}
            trailingIcon={mode === a.mode ? paperIcon('checkmark') : undefined}
            onPress={() => {
              setMode(a.mode);
              closeMenu();
            }}
            title={a.label}
          />
        ))}
        <Divider />
        <Menu.Item
          leadingIcon={paperIcon('compass')}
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
        <Pressable onPress={() => setVisible(true)} style={{ marginLeft: 6, marginRight: 14 }} accessibilityLabel="Account">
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
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>Signed in as</Text>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 }} numberOfLines={1}>
          {email || 'Unknown account'}
        </Text>
      </View>
      <Divider />
      <Menu.Item leadingIcon={paperIcon('exit-outline')} onPress={async () => {
        setVisible(false);
        // Stop this browser's push for the account first, so the next person here doesn't get it.
        await disableWebPush(auth.currentUser?.uid ?? null).catch(() => undefined);
        signOut(auth);
      }} title="Log Out" />
    </Menu>
  );
}

// How wide each screen may grow on a desktop window. Dashboards use the room; reading and chat
// screens stay narrow enough that lines don't run on. Phones are always full width.
// Dashboards and the Messages split view fill the window (up to a very wide monitor).
const FULL_SCREENS = new Set(['Home', 'Fantasy', 'Messages']);
const WIDE_SCREENS = new Set(['Trades']);
const READING_SCREENS = new Set(['ChatBot', 'Chat', 'Extension', 'Following']);

type RailMode = 'full' | 'slim' | 'hidden';
const RAIL_KEY = 'ffh_rail_v1';
const RAIL_LAST_KEY = 'ffh_rail_last_v1';
// With no saved choice, mid-size windows start with the slim icon strip, big ones with names.
const readRail = (width: number): RailMode => {
  try {
    const v = globalThis.localStorage?.getItem(RAIL_KEY);
    if (v === 'full' || v === 'slim' || v === 'hidden') return v;
  } catch {}
  return width < 1200 ? 'slim' : 'full';
};
const readLastShown = (rail: RailMode): 'full' | 'slim' => {
  if (rail !== 'hidden') return rail;
  try {
    return globalThis.localStorage?.getItem(RAIL_LAST_KEY) === 'slim' ? 'slim' : 'full';
  } catch {
    return 'full';
  }
};
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const SIDEBAR_SHORTCUT = IS_MAC ? '⌘ \\' : 'Ctrl \\';

/** The show/hide sidebar button: always in the same top-left spot, with a hint and the shortcut. */
function SidebarToggle({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <View>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityRole="button"
        accessibilityLabel={shown ? 'Hide the sidebar' : 'Show the sidebar'}
        aria-expanded={shown}
        aria-keyshortcuts={IS_MAC ? 'Meta+Backslash' : 'Control+Backslash'}
        style={({ pressed }) => ({
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: hover || !shown ? colors.primary : colors.border,
          backgroundColor: pressed ? colors.primarySoft : hover ? colors.primarySoft : colors.surfaceMuted,
        })}
      >
        <AppIcon name={shown ? 'sidebar-close' : 'sidebar-open'} size={22} color={hover || !shown ? colors.primary : colors.text} active={!shown} />
      </Pressable>
      {hover && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 46, left: 0, zIndex: 50, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.text, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 }}>
          <Text style={{ color: colors.background, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{shown ? 'Hide sidebar' : 'Show sidebar'}</Text>
          <Text style={{ color: colors.background, opacity: 0.7, fontSize: 12 }} numberOfLines={1}>{SIDEBAR_SHORTCUT}</Text>
        </View>
      )}
    </View>
  );
}

const TAB_NAMES: Record<string, string> = { Home: 'Home', Fantasy: 'Fantasy', Trades: 'Trades', ChatBot: 'Assistant', Messages: 'Messages' };
const TAB_GLYPHS: Record<string, AppIconName> = {
  Home: 'home',
  Fantasy: 'football',
  Trades: 'trades',
  ChatBot: 'assistant',
  Messages: 'messages',
};

/** Keeps screens to a sensible column on wide desktop windows; full width on phones. */
function ContentColumn({ route, children }: { route: { name: string }; children: React.ReactNode }) {
  const maxWidth = FULL_SCREENS.has(route.name) ? 2200 : WIDE_SCREENS.has(route.name) ? 1280 : READING_SCREENS.has(route.name) ? 860 : CONTENT_MAX_WIDTH;
  return <View style={{ flex: 1, width: '100%', maxWidth, alignSelf: 'center' }}>{children}</View>;
}

/**
 * Bottom Tab Navigator
 */
function TabNavigator() {
  const { unreadBotMessages, isChatTyping, unreadTradeIdeas } = useFantasy();
  const { unreadCount: unreadChats } = useChat();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  // Desktop-width browsers get a side rail instead of a bottom bar
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  // The side rail on wide windows can be slimmed to icons or put away, like a laptop app's sidebar.
  const [rail, setRail] = useState<RailMode>(() => readRail(width));
  const [lastShown, setLastShown] = useState<'full' | 'slim'>(() => readLastShown(rail));
  const changeRail = (mode: RailMode) => {
    setRail(mode);
    if (mode !== 'hidden') setLastShown(mode);
    try {
      globalThis.localStorage?.setItem(RAIL_KEY, mode);
      if (mode !== 'hidden') globalThis.localStorage?.setItem(RAIL_LAST_KEY, mode);
    } catch {}
  };
  const railShown = wide && rail !== 'hidden';
  const slim = wide && rail === 'slim';
  const toggleSidebar = () => changeRail(rail === 'hidden' ? lastShown : 'hidden');
  const toggleRef = useRef(toggleSidebar);
  toggleRef.current = toggleSidebar;

  // Ctrl+\ (⌘+\ on a Mac) hides or shows the sidebar, like Notion. Not Ctrl+B: that's bold in text boxes.
  useEffect(() => {
    if (!wide || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '\\' && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        toggleRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wide]);
  const railWidth = slim ? 72 : 104;

  return (
    <Tab.Navigator
      screenLayout={ContentColumn}
      tabBar={props => {
        if (!wide) return <BottomTabBar {...props} />;
        // Slides open and shut (width animates on the web); put away it takes no room at all.
        return (
          <View
            aria-hidden={!railShown}
            style={[styles.rail, { width: railShown ? railWidth + 1 : 0, borderRightWidth: railShown ? 1 : 0 }, ({ transitionProperty: 'width', transitionDuration: '200ms', transitionTimingFunction: 'ease-out' } as any)]}
          >
            <View style={{ flex: 1, width: railWidth }}><BottomTabBar {...props} /></View>
            <Pressable
              onPress={() => changeRail(slim ? 'full' : 'slim')}
              accessibilityRole="button"
              accessibilityLabel={slim ? 'Show tab names' : 'Shrink the sidebar to icons'}
              style={({ hovered }: any) => [styles.railToggle, { width: railWidth - 20 }, hovered && { backgroundColor: colors.surfaceMuted }]}
            >
              <Feather name={slim ? 'chevrons-right' : 'chevrons-left'} size={18} color={colors.textMuted} />
              {!slim && <Text style={styles.railToggleText}>Shrink</Text>}
            </Pressable>
          </View>
        );
      }}
      screenOptions={({ route }) => ({
        headerShown: true,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarLabelPosition: wide ? 'below-icon' : undefined,
        // The slim icon strip has no visible names, so each tab still says what it is
        tabBarAccessibilityLabel: TAB_NAMES[route.name] ?? route.name,
        sceneStyle: { backgroundColor: colors.background },
        headerTitleAlign: 'left',
        headerLeft: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: wide ? 8 : 16, gap: 6 }}>
            {wide && <SidebarToggle shown={railShown} onPress={toggleSidebar} />}
            {route.name === 'Home' && <BrandMark size={28} />}
          </View>
        ),
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <HelpAssistant />
            <NotificationBell />
            <SettingsMenu />
            <AccountMenu />
          </View>
        ),
        tabBarIcon: ({ color, size, focused }) => {
          const glyph = TAB_GLYPHS[route.name];

          const showBadge =
            (route.name === 'ChatBot' && !focused && (isChatTyping || unreadBotMessages > 0)) ||
            (route.name === 'Trades' && !focused && unreadTradeIdeas > 0) ||
            (route.name === 'Messages' && unreadChats > 0);
          const badgeCount = route.name === 'Trades' ? unreadTradeIdeas : route.name === 'Messages' ? unreadChats : unreadBotMessages;
          const badgeText =
            route.name === 'ChatBot' && isChatTyping ? '...' : badgeCount > 9 ? '9+' : String(badgeCount);

          return (
            <View style={[styles.tabIconWrapper, wide && styles.tabIconRail, focused && styles.tabIconOn]}>
              {glyph ? (
                <AppIcon name={glyph} size={22} color={color} active={focused} />
              ) : (
                <Ionicons name={focused ? 'game-controller' : 'game-controller-outline'} size={21} color={color} />
              )}
              {showBadge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badgeText}</Text>
                </View>
              ) : null}
            </View>
          );
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarShowLabel: !slim,
        tabBarStyle: wide
          ? { backgroundColor: colors.surface, borderRightWidth: 0, width: railWidth, paddingTop: 12, flex: 1 }
          : { backgroundColor: colors.surface, borderTopColor: colors.border, height: 74, paddingTop: 8, paddingBottom: 12 },
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11, marginTop: 3 },
        tabBarItemStyle: wide ? { height: 68, paddingVertical: 6 } : undefined,
        tabBarActiveBackgroundColor: 'transparent',
        headerStyle: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
        headerTitleStyle: { fontWeight: '700', fontSize: 19, color: colors.text, letterSpacing: -0.2 },
        headerShadowVisible: false,
      })}
    >
      {/* Home's top bar carries the logo; other tabs keep plain titles. */}
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{}}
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
          screenLayout={ContentColumn}
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTitleStyle: { fontWeight: '700', fontSize: 18, color: colors.text },
            headerTintColor: colors.text,
            headerTitleAlign: 'left',
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="MainTabs" component={TabNavigator} options={{ headerShown: false }} layout={({ children }) => children} />
          <Stack.Screen name="PlayerDetails" component={PlayerDetailsScreen} options={{ title: "Player" }} />
          <Stack.Screen name="DefenseRoster" component={DefenseRosterScreen} options={{ title: "Defense" }} />
          <Stack.Screen name="ComparePlayer" component={ComparePlayerScreen} options={{ title: "Compare players" }} />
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
  tabIconWrapper: { width: 52, height: 28, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const },
  tabIconOn: { backgroundColor: c.primarySoft },
  rail: { backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.border, overflow: 'hidden' as const },
  railToggle: { height: 36, marginHorizontal: 10, marginBottom: 14, borderRadius: 10, flexDirection: 'row' as const, gap: 4, alignItems: 'center' as const, justifyContent: 'center' as const },
  railToggleText: { fontSize: 12, fontWeight: '600' as const, color: c.textMuted },
  tabIconRail: { width: 56, height: 32, borderRadius: 16 },
  badge: { position: 'absolute' as const, top: -4, right: 4, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: c.danger, alignItems: 'center' as const, justifyContent: 'center' as const },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' as const },
});
