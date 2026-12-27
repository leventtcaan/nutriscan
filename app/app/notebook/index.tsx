import { router } from 'expo-router';
import { openSection } from '../../src/components/sections';
import { NotebookScreen } from '../../src/features/notebook/NotebookScreen';
import { replaceStored } from '../../src/state/session';

const openWord = (condition: string, word: string) => router.push({ pathname: '/notebook/[word]', params: { word, condition } });

export default function Notebook() {
  return (
    <NotebookScreen
      onWord={openWord}
      onSection={openSection}
      onScan={() => {
        replaceStored(null);
        router.push('/scan');
      }}
    />
  );
}
