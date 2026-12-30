import { useCallback, useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { BookingPage } from './components/BookingPage';
import { ChatRoom } from './components/ChatRoom';

type ActiveRoute =
  | { view: 'booking' }
  | { view: 'admin' }
  | { view: 'chat'; roomId: string; roomKey: string | null; fromAdmin: boolean };

function parseInitialRoute(): ActiveRoute {
  const params = new URLSearchParams(window.location.search);
  const chatId = params.get('chat');
  const key = params.get('key');
  if (chatId) {
    return { view: 'chat', roomId: chatId, roomKey: key, fromAdmin: false };
  }
  if (params.get('admin') === '1' || window.location.hash === '#admin') {
    return { view: 'admin' };
  }
  return { view: 'booking' };
}

function getDefaultDark(): boolean {
  const h = new Date().getHours();
  return h < 6 || h >= 18;
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>(() => parseInitialRoute());
  // Admin session token stays strictly in memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [manualDark, setManualDark] = useState<boolean | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => getDefaultDark());
  const [manualPcMode, setManualPcMode] = useState<boolean | null>(null);
  const [isPcMode, setIsPcMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  // Sync theme to document root for Tailwind v4 @custom-variant dark
  useEffect(() => {
    const activeDark = manualDark !== null ? manualDark : getDefaultDark();
    setIsDark(activeDark);
    document.documentElement.classList.toggle('dark', activeDark);
  }, [manualDark]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (manualDark === null) {
        const autoDark = getDefaultDark();
        setIsDark(autoDark);
        document.documentElement.classList.toggle('dark', autoDark);
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [manualDark]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const handleChange = () => {
      if (manualPcMode === null) {
        setIsPcMode(mq.matches);
      }
    };
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [manualPcMode]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseInitialRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateBooking = useCallback(() => {
    window.history.pushState({}, '', '/');
    setRoute({ view: 'booking' });
  }, []);

  const navigateAdmin = useCallback(() => {
    window.history.pushState({}, '', '/?admin=1');
    setRoute({ view: 'admin' });
  }, []);

  const navigateRoom = useCallback((roomId: string, roomKey: string | null, fromAdmin: boolean) => {
    const params = new URLSearchParams({ chat: roomId });
    if (roomKey) params.set('key', roomKey);
    window.history.pushState({}, '', `/?${params.toString()}`);
    setRoute({ view: 'chat', roomId, roomKey, fromAdmin });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setManualDark((prev) => !(prev !== null ? prev : isDark));
  }, [isDark]);

  const handleToggleLayout = useCallback(() => {
    setManualPcMode((prev) => {
      const next = !(prev !== null ? prev : isPcMode);
      setIsPcMode(next);
      return next;
    });
  }, [isPcMode]);

  if (route.view === 'admin') {
    return (
      <AdminPanel
        token={adminToken}
        onTokenChange={setAdminToken}
        onBack={navigateBooking}
        onOpenRoomAsAdmin={(roomId) => navigateRoom(roomId, null, true)}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  if (route.view === 'chat') {
    return (
      <ChatRoom
        roomId={route.roomId}
        roomKey={route.roomKey}
        adminToken={route.fromAdmin ? adminToken : null}
        onBack={route.fromAdmin ? navigateAdmin : navigateBooking}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  return (
    <BookingPage
      isDark={isDark}
      onToggleTheme={handleToggleTheme}
      isPcMode={isPcMode}
      onToggleLayout={handleToggleLayout}
      onOpenAdmin={navigateAdmin}
      onOpenRoom={(roomId, accessKey) => navigateRoom(roomId, accessKey, false)}
    />
  );
}
