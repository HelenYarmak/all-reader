import { WorkspaceProvider } from '@/features/Workspace';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { AppProvider, useReader } from '@/ui/AppState';

const routes = [
  { name: 'index', title: t.library, icon: require('../assets/library.png') },
  { name: 'vocabulary', title: t.vocabulary, icon: require('../assets/vocabulary.png') },
  { name: 'settings', title: t.settings, icon: require('../assets/settings.png') },
];

function Navigation() {
  const { colors, summary } = useReader();
  const insets = useSafeAreaInsets();
  return (
    <>
      <StatusBar style={summary.theme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.background },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.inactive,
          tabBarStyle: {
            height: 68 + insets.bottom,
            paddingTop: 7,
            paddingBottom: Math.max(insets.bottom, 7),
            backgroundColor: colors.background,
            borderTopColor: colors.stroke,
            elevation: 0,
          },
          tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
          tabBarLabelPosition: 'below-icon',
        }}
      >
        {routes.map(({ name, title, icon }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              tabBarIcon: ({ color }) => (
                <Image
                  accessible={false}
                  source={icon}
                  style={{ width: 24, height: 24, tintColor: color }}
                />
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <WorkspaceProvider>
        <Navigation />
      </WorkspaceProvider>
    </AppProvider>
  );
}
