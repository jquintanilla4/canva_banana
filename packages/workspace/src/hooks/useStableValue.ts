import { useState } from 'react';
import { stableJson } from '../services/nodeGraph/recipeSignature';

export const useStableValue = <Value>(value: Value): Value => {
  const [held, setHeld] = useState({ value });
  if (held.value === value || stableJson(held.value) === stableJson(value)) return held.value;
  setHeld({ value });
  return value;
};
