import { router } from 'expo-router';
import { Platform } from 'react-native';
import { designFlags } from '../../design/flags';
import { LinkRow } from '../../design/rows';
import { symbols } from '../../design/symbols';
import { talkSignInRoute } from '../../navigation/routes/account';
import { voiceLinked } from '../../voice/linked';
import { useAccount } from '../account/store';

/** A named alternative to the composer waveform. Opening Talk never starts a call. */
export function TalkRow({ rowID }: { rowID: string }) {
  const account = useAccount();
  if (!designFlags.talkInAsk || !voiceLinked) return null;
  const signedOut = !account.checking && account.status?.signedIn === false;
  return (
    <LinkRow
      title="Talk to OPAX"
      tinted={Platform.OS === 'ios'}
      titleRole={Platform.OS === 'ios' ? 'strong' : undefined}
      detail={
        signedOut
          ? 'Sign in to ask by voice about votes, speeches and spending.'
          : 'Ask by voice about votes, speeches and spending. Check the sources as you go.'
      }
      symbol={symbols.talk}
      symbolInk="navy"
      onPress={() => router.push(signedOut ? talkSignInRoute : '/talk')}
      accessibilityHint={signedOut ? 'Opens sign in' : 'Opens voice chat'}
      testID={rowID}
    />
  );
}
