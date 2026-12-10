import { Redirect } from 'expo-router';
import { LoadingBlock, Page } from '../ui';
import { useSession } from '../session/session';

export default function IndexScreen() {
  const { status } = useSession();
  if (status === 'ready') {
    return <Redirect href="/home" />;
  }
  if (status === 'anonymous') {
    return <Redirect href="/login" />;
  }
  return (
    <Page>
      <LoadingBlock />
    </Page>
  );
}
