import { router, useLocalSearchParams } from 'expo-router';
import { PersonScreen } from '../../src/features/family/PersonScreen';
import { activatePerson } from '../../src/state/people';

export default function OnePerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <PersonScreen
      id={id}
      onBack={() => router.dismissTo('/family')}
      onConditions={() => {
        // The condition page always edits the active person.
        activatePerson(id).then(() => router.push('/profile?from=person'), () => undefined);
      }}
    />
  );
}
