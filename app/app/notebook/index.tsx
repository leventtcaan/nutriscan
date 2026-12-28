import { router } from 'expo-router';
import { NotebookScreen } from '../../src/features/notebook/NotebookScreen';
import { scanNew } from '../../src/features/results/startScan';

const openWord = (condition: string, word: string) => router.push({ pathname: '/notebook/[word]', params: { word, condition } });

export default function Notebook() {
  return (
    <NotebookScreen
      onWord={openWord}
      onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/me'))}
      onScan={scanNew}
    />
  );
}
