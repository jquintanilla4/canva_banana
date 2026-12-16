export const createLeaveGuard = ({ ask }) => {
  let isRunning = false;
  let isLeaving = false;

  const confirmLeave = reason => {
    if (!isRunning || isLeaving) return true;
    isLeaving = ask(reason);
    return isLeaving;
  };

  return {
    confirmLeave,
    isLeaving: () => isLeaving,
    forgetAnswer: () => { isLeaving = false; },
    reset: () => {
      isRunning = false;
      isLeaving = false;
    },
    setRunning: next => { isRunning = next === true; },
    handleQuit: quit => event => {
      if (!confirmLeave('leave')) {
        event.preventDefault();
        return;
      }
      isLeaving = true;
      quit(event);
    },
    handleUnload: event => {
      if (confirmLeave('leave')) event.preventDefault();
    },
  };
};

export const createSettingsChange = ({ leaveGuard, getStatus, reload }) => async (sender, change) => {
  if (!leaveGuard.confirmLeave('settings')) return { ...getStatus(), notApplied: true };
  let needsReload = false;
  try {
    needsReload = await change();
    return getStatus();
  } finally {
    if (needsReload) reload(sender);
    else leaveGuard.forgetAnswer();
  }
};
