import { useCallback, useState } from 'react';
import { workspaceStorageKey } from '../services/runtimeConfig';

const SOUND_CAPTIONS_STORAGE_KEY = 'sound-captions-v1';

const readStoredSoundCaptions = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(workspaceStorageKey(SOUND_CAPTIONS_STORAGE_KEY)) === 'true';
  } catch {
    return false;
  }
};

const storeSoundCaptions = (isEnabled: boolean): void => {
  try {
    window.localStorage.setItem(workspaceStorageKey(SOUND_CAPTIONS_STORAGE_KEY), String(isEnabled));
  } catch {
    return;
  }
};

export const useSoundCaptions = () => {
  const [soundCaptions, setSoundCaptionsState] = useState(readStoredSoundCaptions);
  const setSoundCaptions = useCallback((isEnabled: boolean) => {
    storeSoundCaptions(isEnabled);
    setSoundCaptionsState(isEnabled);
  }, []);
  const toggleSoundCaptions = useCallback(() => {
    setSoundCaptionsState(currentValue => {
      const nextValue = !currentValue;
      storeSoundCaptions(nextValue);
      return nextValue;
    });
  }, []);
  return { soundCaptions, setSoundCaptions, toggleSoundCaptions };
};
