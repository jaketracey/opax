import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Platform, type ViewProps } from 'react-native';

// Static name is registered as an exact grant in native-review-policy.js.
export type NativeVoice = {
  communityRequest(
    path: string,
    method: string,
    body: string | null,
  ): Promise<unknown>;
  chatRequest(
    path: string,
    method: string,
    body: string | null,
  ): Promise<unknown>;
  supportsAppleSignIn?(): boolean;
  authorizeApple?(deleting: boolean): Promise<unknown>;
  hasAppleSession?(): Promise<boolean>;
  resendAppleCode?(id: string): Promise<unknown>;
  snapshot(): Promise<unknown>;
  status(): Promise<unknown>;
  requestCode(email: string): Promise<unknown>;
  consumeCode(challengeId: string, code: string): Promise<unknown>;
  consent(): Promise<unknown>;
  setConsent(granted: boolean): Promise<unknown>;
  sendText(text: string): Promise<unknown>;
  discardEvidence(): Promise<unknown>;
  background(): Promise<unknown>;
  start(): Promise<unknown>;
  mute(muted: boolean): Promise<unknown>;
  end(): Promise<unknown>;
  logout(): Promise<unknown>;
  requestDeletionCode(): Promise<unknown>;
  deleteAccount(challengeId: string, code: string): Promise<unknown>;
  addListener(
    name: 'onVoiceEvent' | 'onVoiceLevel',
    listener: (value: unknown) => void,
  ): { remove(): void };
  /** Android e2e builds: true only on the emulator, whose host alias the fixture origin uses. */
  readonly e2eOnEmulator?: boolean;
};
const native = requireOptionalNativeModule<NativeVoice>('OpaxVoice');
export default native;
export const AppleButton =
  Platform.OS === 'ios' && native?.supportsAppleSignIn?.()
    ? requireNativeView<
        ViewProps & { lightButton: boolean; onActivate(): void }
      >('OpaxVoice')
    : null;
