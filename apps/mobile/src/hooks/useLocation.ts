import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export type LocationStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'error';

export interface Coords {
  lat: number;
  lng: number;
}

export interface UseLocation {
  status: LocationStatus;
  coords: Coords | null;
  request: () => Promise<void>;
}

export function useLocation(): UseLocation {
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [coords, setCoords] = useState<Coords | null>(null);

  const request = async () => {
    setStatus('requesting');
    try {
      const { status: permStatus } = await Location.requestForegroundPermissionsAsync();
      if (permStatus !== 'granted') {
        setStatus('denied');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      setStatus('granted');
    } catch {
      setStatus('error');
    }
  };

  // Auto-request permission on mount; user can re-trigger via request()
  useEffect(() => {
    void request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { status, coords, request };
}
