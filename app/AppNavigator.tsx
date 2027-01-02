// AppNavigator.tsx
import { useVisibleScrollbars } from './components/visibleScrollbar';
import { PageColumnContext } from './components/PageColumn';
import React, { useEffect, useRef, useState } from 'react';
import { BottomTabBar, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer, NavigatorScreenParams, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { Ionicons, paperIcon } from './components/Icon';
import AppIcon, { type AppIconName } from './components/AppIcons';
import { Image, Modal, Platform, Pressable, View, Text, useWindowDimensions } from 'react-native';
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
import LocalAiScreen from "./screens/LocalAiScreen";
import FollowingScreen from "./screens/FollowingScreen";
import TeamScreen from "./screens/TeamScreen";
import SettingsPanel from './components/SettingsPanel';
import { CloseChip, Grabber, useSheetLayout } from './components/Sheet';
import BrandMark from './components/BrandMark';
import HeaderIconButton from './components/HeaderIconButton';
import NotificationBell from './components/NotificationBell';
import HelpAssistant from './components/HelpAssistant';
import { TourTarget } from './components/TourTarget';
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
import { CONTENT_MAX_WIDTH, display, popupSurface, type Palette } from './theme';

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
  LocalAi: undefined;
  // Players and teams you follow, organized by your team / free agents / other teams
  Following: undefined;
  // One NFL team: ranked team stats, players' usage, games and depth chart
  Team: { team: string };
  // One league or one-to-one chat; draftTrade attaches a trade to the next message
  Chat: { chatId: string; draftTrade?: import('./services/leagueChatCore').TradeCard };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

/** The signed-in account, kept current (photo and email can arrive after first render). */
function useCurrentUser() {
  const [user, setUser] = useState(auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return user;
}

/**
 * Top-right profile button: your Google photo (or your initial). Opens a small card with who
 * you're signed in as and Log out.
 */
function AccountMenu() {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const user = useCurrentUser();
  const { photoURL, initial, email } = accountDisplay(user);
  const showPhoto = !!photoURL && !photoFailed;
  const { phone, backdrop, sheet } = useSheetLayout();
  const close = () => setVisible(false);
  const avatar = (size: number) =>
    showPhoto ? (
      <Image
        source={{ uri: photoURL! }}
        onError={() => setPhotoFailed(true)}
        // Google's photo links refuse some referrers
        {...({ referrerPolicy: 'no-referrer' } as any)}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.border }}
        accessibilityLabel="Your profile picture"
      />
    ) : (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.onPrimary, ...display, fontSize: size * 0.55 }}>{initial}</Text>
      </View>
    );

  return (
    <>
      <Pressable onPress={() => setVisible(true)} style={{ marginLeft: 6, marginRight: 14 }} accessibilityLabel="Account">
        {avatar(30)}
      </Pressable>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <Pressable
          style={[{ flex: 1, backgroundColor: colors.overlay }, phone ? backdrop : { alignItems: 'flex-end', justifyContent: 'flex-start', paddingTop: 64, paddingRight: 16 }]}
          onPress={close}
        >
          <Pressable style={[popupSurface(colors), { padding: 16, gap: 14 }, phone ? sheet : [sheet, { width: 300, maxWidth: 300 }]]} onPress={e => e.stopPropagation?.()}>
            {phone && <Grabber />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ padding: 3, borderRadius: 32, borderWidth: 2, borderColor: colors.primary }}>{avatar(50)}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ ...display, fontSize: 26, lineHeight: 28, color: colors.text }}>Signed in</Text>
                <Text style={{ fontSize: 13, color: colors.textMuted }} numberOfLines={1}>{email || 'Unknown account'}</Text>
              </View>
              <CloseChip onPress={close} />
            </View>
            <Pressable
              onPress={async () => {
                close();
                // Stop this browser's push for the account first, so the next person here doesn't get it.
                await disableWebPush(auth.currentUser?.uid ?? null).catch(() => undefined);
                signOut(auth);
              }}
              accessibilityRole="button"
              style={({ pressed, hovered }: any) => ({
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12,
                borderRadius: 999, backgroundColor: pressed || hovered ? colors.danger : colors.dangerSoft,
              })}
            >
              {({ pressed, hovered }: any) => (
                <>
                  <Ionicons name="exit-outline" size={18} color={pressed || hovered ? colors.onPrimary : colors.danger} />
                  <Text style={{ fontWeight: '800', fontSize: 14, color: pressed || hovered ? colors.onPrimary : colors.danger }}>Log out</Text>
                </>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

// How wide each screen may grow on a desktop window. Dashboards use the room; reading and chat
// screens stay narrow enough that lines don't run on. Phones are always full width.
// Dashboards and the Messages split view fill the window (up to a very wide monitor).
const FULL_SCREENS = new Set(['Home', 'Fantasy', 'Messages']);
const WIDE_SCREENS = new Set(['Following', 'Trades', 'Team']);
const READING_SCREENS = new Set(['ChatBot', 'Chat', 'Extension', 'LocalAi']);
// One long scrolling page each: the page scrolls at full window width (scrollbar at the right
// edge) and the screen centers its content to the column width itself (see PageColumn).
const PAGE_SCROLL_SCREENS = new Set(['ChatBot', 'Extension', 'LocalAi', 'Following', 'Team', 'PlayerDetails', 'ComparePlayer', 'DefenseRoster', 'Trades']);
// The player page uses two columns on laptops, so it gets more room than a plain screen.
const PROFILE_SCREENS = new Set(['PlayerDetails']);

type RailMode = 'full' | 'hidden';
const RAIL_KEY = 'ffh_rail_v1';
// The sidebar is open or put away; an older saved "slim" choice counts as open.
const readRail = (): RailMode => {
  try {
    return globalThis.localStorage?.getItem(RAIL_KEY) === 'hidden' ? 'hidden' : 'full';
  } catch {
    return 'full';
  }
};
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const SIDEBAR_SHORTCUT = IS_MAC ? '⌘ \\' : 'Ctrl \\';

/** The show/hide sidebar button: always in the same top-left spot, with a hint and the shortcut. */
function SidebarToggle({ shown, onPress, onHoverChange }: { shown: boolean; onPress: () => void; onHoverChange?: (on: boolean) => void }) {
  const { colors } = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <View style={{ zIndex: 20 }}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => { setHover(true); onHoverChange?.(true); }}
        onHoverOut={() => { setHover(false); onHoverChange?.(false); }}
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
        <View pointerEvents="none" style={{ position: 'absolute', top: 44, left: 44, zIndex: 50, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.text, borderRadius: 8, paddingVertical: 4, paddingHorizontal: 10 }}>
          <Text style={{ color: colors.background, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{shown ? 'Hide sidebar' : 'Click to keep it open'}</Text>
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
  const maxWidth = FULL_SCREENS.has(route.name) ? 2200 : PROFILE_SCREENS.has(route.name) ? 1600 : WIDE_SCREENS.has(route.name) ? 1280 : READING_SCREENS.has(route.name) ? 860 : CONTENT_MAX_WIDTH;
  if (Platform.OS === 'web' && PAGE_SCROLL_SCREENS.has(route.name)) {
    return (
      <PageColumnContext.Provider value={maxWidth}>
        <View style={{ flex: 1, width: '100%' }}>{children}</View>
      </PageColumnContext.Provider>
    );
  }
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
  // The side rail on wide windows can be put away, like a laptop app's sidebar.
  const [rail, setRail] = useState<RailMode>(readRail);
  const changeRail = (mode: RailMode) => {
    setRail(mode);
    try { globalThis.localStorage?.setItem(RAIL_KEY, mode); } catch {}
  };
  const railShown = wide && rail !== 'hidden';
  const toggleSidebar = () => changeRail(rail === 'hidden' ? 'full' : 'hidden');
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
  const railWidth = 104;

  // Hover-to-peek: while the sidebar is put away, pointing at its button slides it out over the
  // page. It goes away once the pointer has left both the button and the sidebar (a short grace
  // period lets the pointer travel from one to the other).
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverPeek = (on: boolean) => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = null;
    if (on) setPeek(true);
    else peekTimer.current = setTimeout(() => setPeek(false), 220);
  };
  useEffect(() => () => { if (peekTimer.current) clearTimeout(peekTimer.current); }, []);
  useEffect(() => { if (railShown || !wide) setPeek(false); }, [railShown, wide]);
  const peeking = wide && !railShown && peek;

  return (
    <Tab.Navigator
      screenLayout={ContentColumn}
      tabBar={props => {
        if (!wide) return <BottomTabBar {...props} />;
        // Slides open and shut (width animates on the web); put away it takes no room at all.
        // While peeking it floats over the page under the top bar, with a shadow instead of a border.
        const w = railWidth;
        const open = railShown || peeking;
        return (
          <Pressable
            accessible={false}
            focusable={false}
            onHoverIn={() => { if (!railShown) hoverPeek(true); }}
            onHoverOut={() => { if (!railShown) hoverPeek(false); }}
            aria-hidden={!open}
            style={[
              styles.rail,
              { width: open ? w + (railShown ? 1 : 0) : 0, borderRightWidth: railShown ? 1 : 0 },
              !railShown && styles.railPeek,
              ({ transitionProperty: 'width', transitionDuration: '200ms', transitionTimingFunction: 'ease-out', cursor: 'auto' } as any),
            ]}
          >
            <View style={{ flex: 1, width: w }}><BottomTabBar {...props} /></View>
          </Pressable>
        );
      }}
      screenOptions={({ route }) => ({
        headerShown: true,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarLabelPosition: wide ? 'below-icon' : undefined,
        // Each tab says what it is to screen readers, whatever the icon looks like
        tabBarAccessibilityLabel: TAB_NAMES[route.name] ?? route.name,
        sceneStyle: { backgroundColor: colors.background },
        headerTitleAlign: 'left',
        headerLeft: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: wide ? 8 : 16, gap: 6 }}>
            {wide && <SidebarToggle shown={railShown} onPress={toggleSidebar} onHoverChange={on => { if (!railShown) hoverPeek(on); }} />}
            {route.name === 'Home' && <BrandMark size={28} />}
          </View>
        ),
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TourTarget id="help"><HelpAssistant /></TourTarget>
            <TourTarget id="bell"><NotificationBell /></TourTarget>
            <SettingsPanel />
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
            <TourTarget id={`tab-${route.name}`} tab>
            <View style={[styles.tabIconWrapper, wide && styles.tabIconRail, focused && (wide ? styles.tabIconOnRail : styles.tabIconOn)]}>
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
            </TourTarget>
          );
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: wide
          ? { backgroundColor: colors.sidebar, borderRightWidth: 0, width: railWidth, paddingTop: 12, flex: 1 }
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
  // Stylesheet for side-by-side panes that show their own scrollbar (see visibleScrollbar).
  useVisibleScrollbars();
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
          <Stack.Screen name="LocalAi" component={LocalAiScreen} options={{ title: "AI on your computer" }} />
          <Stack.Screen name="Following" component={FollowingScreen} options={{ title: "Following" }} />
          <Stack.Screen name="Team" component={TeamScreen} options={{ title: "Team" }} />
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
  tabIconOnRail: { backgroundColor: c.sidebarActive, shadowColor: c.shadowColor, shadowOpacity: 1, shadowRadius: 6, shadowOffset: { width: 0, height: 1 } },
  rail: { backgroundColor: c.sidebar, borderRightWidth: 1, borderRightColor: c.border, overflow: 'hidden' as const },
  railPeek: { position: 'absolute' as const, left: 0, top: 64, bottom: 0, zIndex: 1000, borderTopRightRadius: 14, borderBottomRightRadius: 14, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 6, height: 0 } },
  tabIconRail: { width: 56, height: 32, borderRadius: 16 },
  badge: { position: 'absolute' as const, top: -4, right: 4, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: c.danger, alignItems: 'center' as const, justifyContent: 'center' as const },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' as const },
});
