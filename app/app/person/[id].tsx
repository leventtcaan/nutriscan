import { router, useLocalSearchParams } from 'expo-router';
import { PersonScreen } from '../../src/features/family/PersonScreen';

export default function OnePerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <PersonScreen
      id={id}
      onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/family'))}
      onVisit={() => router.push({ pathname: '/visit/[id]', params: { id } })}
      onCard={() => router.push({ pathname: '/card/[id]', params: { id } })}
      onList={() => router.push({ pathname: '/list', params: { person: id } })}
      onConditions={() => router.push({ pathname: '/profile', params: { from: 'person', person: id } })}
    />
  );
}
