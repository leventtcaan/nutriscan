import { router, useLocalSearchParams } from 'expo-router';
import { openSection } from '../src/components/sections';
import { FILTERS } from '../src/features/history/history';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
import { openFromTrip } from '../src/features/results/photo';
import { scanNew, typeNew } from '../src/features/results/startScan';

const open = (id: string) => router.push({ pathname: '/pantry/[id]', params: { id } });

export default function History() {
  const { filter, compare } = useLocalSearchParams<{ filter?: string; compare?: string }>();
  return (
    <HistoryScreen
      filter={FILTERS.find((each) => each === filter)}
      compareWith={compare}
      onScan={scanNew}
      onType={typeNew}
      onOpen={open}
      onOpenTrip={(item) => {
        openFromTrip(item);
        router.push('/results');
      }}
      onSend={(person) => router.push(person ? { pathname: '/list', params: { person } } : '/list')}
      onCompare={(first, second) => router.push({ pathname: '/compare', params: { first, second } })}
      onSection={openSection}
    />
  );
}
