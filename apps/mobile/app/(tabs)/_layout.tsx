import { Feather } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

type FeatherName = keyof typeof Feather.glyphMap;

function TabIcon({ name, color }: { name: FeatherName; color: string }) {
  return <Feather name={name} size={20} color={color} />;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#1a100a',
          borderTopColor: '#33241b',
          borderTopWidth: 0.5,
          height: 88,
          paddingTop: 10,
        },
        tabBarActiveTintColor: '#c8a35a',
        tabBarInactiveTintColor: '#8a7a68',
        tabBarLabelStyle: {
          fontFamily: 'Inter_500Medium',
          fontSize: 11,
          letterSpacing: 0.5,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <TabIcon name="home" color={color} />,
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: 'Discover',
          tabBarIcon: ({ color }) => <TabIcon name="compass" color={color} />,
        }}
      />
      <Tabs.Screen
        name="assistant"
        options={{
          title: 'Concierge',
          tabBarIcon: ({ color }) => <TabIcon name="message-circle" color={color} />,
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Bookings',
          tabBarIcon: ({ color }) => <TabIcon name="calendar" color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'You',
          tabBarIcon: ({ color }) => <TabIcon name="user" color={color} />,
        }}
      />
    </Tabs>
  );
}
