/**
 * Browser-selection helpers (DOM utilities, no app state).
 * Extracted from workspace.js (AGENTS.md section 5.3 step 2); behavior unchanged.
 */

function getPlainOffsetInContainer(containerEl, boundaryNode, boundaryOffset) {
  if (!containerEl || !containerEl.contains(boundaryNode)) return null;
  let offset = 0;
  let done = false;
  function walk(node) {
    if (done) return;
    if (node === boundaryNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        offset += Math.min(boundaryOffset, node.textContent.length);
        done = true;
        return;
      }
      const children = node.childNodes;
      const limit = Math.min(boundaryOffset, children.length);
      for (let i = 0; i < limit; i += 1) {
        offset += children[i].textContent.length;
      }
      done = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      offset += node.textContent.length;
    } else {
      for (const child of node.childNodes) {
        walk(child);
        if (done) return;
      }
    }
  }
  walk(containerEl);
  return offset;
}

export function getSelectionOffsetsInSentence(sentenceTextEl) {
  if (!sentenceTextEl) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (typeof range.intersectsNode === 'function' && !range.intersectsNode(sentenceTextEl)) {
    return null;
  }

  const totalLen = sentenceTextEl.textContent.length;
  if (totalLen === 0) return null;

  let start = getPlainOffsetInContainer(sentenceTextEl, range.startContainer, range.startOffset);
  let end = getPlainOffsetInContainer(sentenceTextEl, range.endContainer, range.endOffset);

  if (start === null) {
    const containerRange = document.createRange();
    containerRange.selectNodeContents(sentenceTextEl);
    if (range.compareBoundaryPoints(Range.START_TO_START, containerRange) <= 0) {
      start = 0;
    } else {
      return null;
    }
  }
  if (end === null) {
    const containerRange = document.createRange();
    containerRange.selectNodeContents(sentenceTextEl);
    if (range.compareBoundaryPoints(Range.END_TO_END, containerRange) >= 0) {
      end = totalLen;
    } else {
      return null;
    }
  }

  if (end <= start) return null;
  const text = sentenceTextEl.textContent.slice(start, end);
  if (!text.trim()) return null;
  return { start, end, text };
}

export function clearBrowserSelection() {
  const sel = window.getSelection();
  if (sel && typeof sel.removeAllRanges === 'function') {
    sel.removeAllRanges();
  }
}

export function getSelectedTextInsideCell(cellEl, clickedSentenceEl) {
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) {
    const text = sel.toString().trim();
    if (text && sel.anchorNode && cellEl.contains(sel.anchorNode)) {
      return { text, fromSelection: true };
    }
  }
  if (clickedSentenceEl) {
    const txtNode = clickedSentenceEl.querySelector('.sentence-text');
    const sentenceText = txtNode ? txtNode.textContent.trim() : '';
    if (sentenceText) return { text: sentenceText, fromSelection: false };
  }
  return { text: '', fromSelection: false };
}

export function truncateLabel(text, maxLen = 28) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}
