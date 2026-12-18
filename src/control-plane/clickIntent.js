'use strict';

const SELECTION_CONTROL_ROLES = new Set([
  'checkbox',
  'menuitemcheckbox',
  'radio',
  'radio button',
  'menuitemradio',
  'switch'
]);

function isSelectionControlRole(role) {
  return SELECTION_CONTROL_ROLES.has(String(role || '').trim().toLowerCase());
}

function isSelectionControl(role, tagName, inputType, hasSelectionState = false) {
  const tag = String(tagName || '').trim().toLowerCase();
  const type = String(inputType || '').trim().toLowerCase();
  return isSelectionControlRole(role) ||
    (tag === 'input' && (type === 'checkbox' || type === 'radio')) ||
    hasSelectionState === true;
}

/**
 * Opening/viewing/importing an item is not the same as checking its selection
 * control. Avoid checkbox-like targets unless the user's request explicitly
 * asks for a selection/toggle operation.
 */
function shouldAvoidSelectionControls(userGoal) {
  const goal = String(userGoal || '').toLowerCase();
  if (!goal) return false;
  const asksToOpen = /\b(?:open|launch|view|enter|edit|load|import)\b/.test(goal);
  const selectionTerms = /\b(?:select|selecting|checkbox|tick|ticking|toggle|toggling|uncheck|unchecking|deselect|deselecting)\b|\b(?:check|checking|mark|marking)\s+(?:the\s+)?(?:box|checkbox)\b/;
  const negatesSelection = /\b(?:do not|don't|never|avoid|without|not)\s+(?:select|selecting|checkbox|tick|ticking|mark(?:ing)?\s+(?:the\s+)?(?:box|checkbox)|check(?:ing)?\s+(?:the\s+)?(?:box|checkbox)|toggle|toggling|uncheck|unchecking|deselect|deselecting)\b/.test(goal);
  const explicitlySelects = selectionTerms.test(goal) && !negatesSelection;
  return asksToOpen && !explicitlySelects;
}

module.exports = {
  isSelectionControlRole,
  isSelectionControl,
  shouldAvoidSelectionControls
};
