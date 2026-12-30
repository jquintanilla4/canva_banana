export const chatGPTErrorKey = (detail: string | undefined) => {
  if (detail === 'chatgpt:limit') return 'chatGPT.limit';
  if (detail === 'chatgpt:restricted') return 'chatGPT.restricted';
  if (detail === 'chatgpt:incomplete') return 'chatGPT.incomplete';
  if (detail === 'chatgpt:revoked') return 'chatGPT.revoked';
  if (detail === 'chatgpt:storage') return 'chatGPT.storage';
  if (detail === 'chatgpt:reconnect') return 'chatGPT.reconnect';
  if (detail === 'chatgpt:noModels') return 'chatGPT.noModels';
  return 'chatGPT.failed';
};
