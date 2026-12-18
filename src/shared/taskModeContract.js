'use strict';

/**
 * Stable status response for the renderer's Task Mode Work Panel. `activeTask`
 * is retained as a compatibility alias while `currentTask` is the canonical key.
 */
function createTaskModeStatus(runtime) {
  const currentTask = runtime?.currentTask || null;
  return {
    enabled: Boolean(runtime?.taskModeEnabled),
    currentTask,
    activeTask: currentTask
  };
}

module.exports = { createTaskModeStatus };
