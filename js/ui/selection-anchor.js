/**
 * Keeps the newly selected alignment group at the same screen position while
 * selection classes change. Sentence action links are shown only in the selected
 * group (see `.sentence-actions` rules in styles/app.css), so selecting a
 * group lower on the page hides the previous group's actions above it; without
 * this, the clicked text would jump up under the pointer.
 */
export function keepGroupInPlace(viewportEl, listEl, groupId, mutate) {
  const target = groupId
    ? listEl.querySelector(`.alignment-group[data-group-id="${CSS.escape(groupId)}"]`)
    : null;
  const before = target ? target.getBoundingClientRect().top : null;
  mutate();
  if (target && target.isConnected && before !== null) {
    const delta = target.getBoundingClientRect().top - before;
    if (Math.abs(delta) > 1) viewportEl.scrollTop += delta;
  }
}
