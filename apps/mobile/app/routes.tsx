import { useLocalSearchParams } from 'expo-router';
import RouteBrowser from '../src/screens/RouteBrowser';

/** The route (practice) or the textbook (theory), entered from the fork on the «Маршруты» tab. */
export default function Routes() {
  const params = useLocalSearchParams<{ view?: string; subject?: string }>();
  return <RouteBrowser mode={params.view === 'book' ? 'book' : 'route'} subject={params.subject === 'math' ? 'math' : params.subject === 'reading' ? 'reading' : undefined} />;
}
